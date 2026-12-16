import type { OPSQLiteVectorStore } from '@react-native-rag/op-sqlite';
import type {
  Message,
  RetrievalStats,
  SourceDocument,
} from '../../../database/chatRepository';
import type { Attachment } from '../../../hooks/useAttachment';
import { useLLMStore, type LLMStore } from '../../../store/llmStore';
import { useSourceStore } from '../../../store/sourceStore';
import { useWebSearchStore } from '../../../store/webSearchStore';
import { chosenConversationMemory } from '../../../utils/conversationWindow';
import type { LFMEmbeddings } from '../../../utils/lfmEmbeddings';
import type { AttachedDocument } from '../../../utils/planTurnWindow';
import { gatherDocumentSources } from './gatherDocumentSources';
import { gatherWebSources } from './gatherWebSources';
import { planSourceRoom } from './planSourceRoom';
import { withWebAgentWindow } from '../../../utils/planTurnWindow';
import { browsesCompactly, chatToolsForTurn } from './chatToolsForTurn';
import { resultsFromWebContext } from '../../../utils/web/agent/agentSources';
import {
  COMPACT_WEB_AGENT_SEARCH_READ_PAGES,
  WEB_AGENT_SEARCH_READ_PAGES,
} from '../../../constants/tool-calling';
import { searchChatDocuments } from './searchChatDocuments';
import { hasMemoryForWebSearch } from '../../../utils/modelCompatibility';

export type BuildSources = Parameters<LLMStore['sendChatMessage']>[2];

export interface SourceBuilderParams {
  targetChatId: number;
  userInput: string;
  imagePath?: string;
  attachments?: Attachment[];
  history: Message[];
  enabledSources: number[];
  systemPrompt: string;
  thinkingEnabled: boolean;
  vectorStore: OPSQLiteVectorStore | null;
  embeddings: LFMEmbeddings | null;
  runWithModelOffloaded: LLMStore['runWithModelOffloaded'];
  enableSource: (chatId: number, sourceId: number) => Promise<void>;
}

const attachedDocumentsOf = (attachments?: Attachment[]): AttachedDocument[] =>
  (attachments ?? []).flatMap((attachment) =>
    attachment.type === 'document' && attachment.sourceId
      ? [{ sourceId: attachment.sourceId, name: attachment.name ?? '' }]
      : []
  );

const existingAttachmentSourceIds = (
  targetChatId: number,
  attachments: Attachment[] | undefined,
  existingSourceIds: Set<number>
): number[] =>
  attachedDocumentsOf(attachments)
    .map((document) => document.sourceId)
    .filter((sourceId) => {
      const exists = existingSourceIds.has(sourceId);
      if (!exists) {
        console.warn('Skipping missing attachment source before send', {
          chatId: targetChatId,
          sourceId,
        });
      }
      return exists;
    });

export const createSourceBuilder = ({
  targetChatId,
  userInput,
  imagePath,
  attachments,
  history,
  enabledSources,
  systemPrompt,
  thinkingEnabled,
  vectorStore,
  embeddings,
  runWithModelOffloaded,
  enableSource,
}: SourceBuilderParams): BuildSources => {
  const memory = chosenConversationMemory();
  const attachedDocuments = attachedDocumentsOf(attachments);

  const readDigest = (): string | undefined => {
    const llmState = useLLMStore.getState();
    return llmState.activeChatDigestChatId === targetChatId
      ? (llmState.activeChatDigest ?? undefined)
      : undefined;
  };

  return async (signal, readyModel) => {
    const model = readyModel ?? useLLMStore.getState().model;
    const room = await planSourceRoom({
      model,
      memory,
      thinkingEnabled,
      attachedDocuments,
      vectorStore,
    });
    const webSearchEnabled = useWebSearchStore
      .getState()
      .isEnabled(targetChatId);
    const sources = useSourceStore.getState().sources;
    const attachmentSourceIds = existingAttachmentSourceIds(
      targetChatId,
      attachments,
      new Set(sources.map((source) => source.id))
    );

    let context: string[] = [];
    let sourceDocuments: SourceDocument[] = [];
    let preferredSourceDocuments: SourceDocument[] = [];
    let recallSimilarities: Map<number, number> | null = null;
    const retrievalStats: RetrievalStats = room.turnWindow
      ? { window: room.turnWindow.stats }
      : {};
    const hasRagSources =
      enabledSources.length > 0 || attachmentSourceIds.length > 0;
    const agentWindow =
      room.turnWindow && model
        ? withWebAgentWindow(room.turnWindow, model, thinkingEnabled)
        : undefined;
    const searchReadPages = browsesCompactly(agentWindow?.stats.tokens)
      ? COMPACT_WEB_AGENT_SEARCH_READ_PAGES
      : WEB_AGENT_SEARCH_READ_PAGES;
    const searchWebForTool = async (
      query: string,
      toolSignal?: AbortSignal
    ) => {
      const found = await gatherWebSources({
        webSearchEnabled: true,
        userInput: query,
        documentAttachedHere: false,
        answersFromDocument: false,
        history: [],
        readDigest: () => undefined,
        embeddings,
        modelProfile: room.modelProfile,
        context: [],
        systemPrompt,
        signal: toolSignal ?? signal,
        runWithModelOffloaded,
      });
      return found?.context.join('\n\n') ?? '';
    };
    const readWebForTool = async (query: string, toolSignal?: AbortSignal) => {
      const found = await gatherWebSources({
        webSearchEnabled: true,
        userInput: query,
        documentAttachedHere: false,
        answersFromDocument: false,
        history: [],
        readDigest: () => undefined,
        embeddings,
        modelProfile: {
          ...room.modelProfile,
          webPlanner: 'verbatim',
          webSplitQuestionParts: false,
          webRetrievalFetchTopN: searchReadPages,
          webFetchTopNContent: Math.min(
            room.modelProfile.webFetchTopNContent,
            searchReadPages
          ),
        },
        context: [],
        systemPrompt,
        signal: toolSignal ?? signal,
        runWithModelOffloaded,
      });
      return found
        ? resultsFromWebContext(found.context, found.sourceDocuments)
        : [];
    };
    const searchDocumentsForTool =
      vectorStore && hasRagSources
        ? (query: string) =>
            searchChatDocuments(query, {
              sourceIds: [
                ...new Set([...enabledSources, ...attachmentSourceIds]),
              ],
              attachmentSourceIds,
              vectorStore,
              sources,
              embeddings,
              model,
            })
        : undefined;
    const toolSet = chatToolsForTurn({
      question: userInput,
      chatId: targetChatId,
      model,
      thinkingEnabled,
      imagePath,
      webSearchEnabled,
      searchWeb: searchWebForTool,
      readWeb: hasMemoryForWebSearch(model) ? readWebForTool : undefined,
      searchDocuments: searchDocumentsForTool,
      windowTokens: agentWindow?.stats.tokens,
      earlierUserMessages: history
        .filter((message) => message.role === 'user')
        .map((message) => message.content),
      earlierAnswers: history
        .filter((message) => message.role === 'assistant')
        .map((message) => message.content),
    });
    const browsesForTurn = toolSet?.maxRounds !== undefined;
    const turnWindow =
      browsesForTurn && agentWindow ? agentWindow : room.turnWindow;
    if (turnWindow) retrievalStats.window = turnWindow.stats;
    const offersTool = (name: string) =>
      !!toolSet?.tools.some((tool) => tool.schema.name === name);

    if (vectorStore && hasRagSources && !offersTool('search_documents')) {
      const documents = await gatherDocumentSources({
        userInput,
        attachmentSourceIds,
        enabledSources,
        sources,
        vectorStore,
        embeddings,
        room,
        model,
        memory,
        thinkingEnabled,
        history,
        readDigest,
        runWithModelOffloaded,
      });
      ({ context, sourceDocuments, preferredSourceDocuments } = documents);
      recallSimilarities = documents.recallSimilarities;
      retrievalStats.rag = documents.stats;
    }

    const answersFromDocument = sourceDocuments.length > 0;
    const web = await gatherWebSources({
      webSearchEnabled:
        webSearchEnabled && !offersTool('web_search') && !browsesForTurn,
      userInput,
      imagePath,
      documentAttachedHere: attachmentSourceIds.length > 0,
      answersFromDocument,
      history,
      readDigest,
      embeddings,
      modelProfile: room.modelProfile,
      context,
      systemPrompt,
      signal,
      runWithModelOffloaded,
    });
    if (web) {
      context = [...context, ...web.context];
      sourceDocuments = [...sourceDocuments, ...web.sourceDocuments];
      if (web.stats) retrievalStats.web = web.stats;
    }

    for (const sourceId of attachmentSourceIds) {
      if (!enabledSources.includes(sourceId)) {
        await enableSource(targetChatId, sourceId);
      }
    }

    return {
      context,
      sourceDocuments,
      preferredSourceDocuments,
      webIntent: web?.webIntent,
      webIntentKind: web?.webIntentKind,
      webSubQueries: web?.webSubQueries,
      webWeak: web?.webWeak,
      webSearchFailed: web?.webSearchFailed,
      retrievalStats,
      recallSimilarities,
      answersFromDocument,
      ceilingTokens: turnWindow?.ceilingTokens,
      conversationMemory: memory,
      toolSet,
    };
  };
};
