import type { Model } from '../../../database/modelRepository';
import { getMessagesFromOtherChats } from '../../../database/chatRepository';
import {
  isToolCallingReady,
  isWebSearchReady,
} from '../../../constants/model-profiles';
import { useLLMStore } from '../../../store/llmStore';
import { useSettingsStore } from '../../../store/settingsStore';
import {
  createChatTools,
  type ChatToolSet,
} from '../../../utils/tools/chatTools';
import {
  CONVERSATION_SEARCH_POOL,
  describeConversationHits,
  searchConversationMessages,
} from '../../../utils/tools/conversationSearch';
import { deviceActions } from '../../../utils/tools/deviceActions';
import { readDeviceStatus } from '../../../utils/tools/deviceStatus';
import { selectToolsForTurn } from '../../../utils/tools/toolSelection';
import {
  continuesTimeQuestion,
  needsTimeConversion,
} from '../../../utils/tools/timeZones';
import {
  COMPACT_WEB_AGENT_PROMPT_RESERVE_TOKENS,
  COMPACT_WEB_AGENT_ROUNDS,
  COMPACT_WEB_AGENT_TOOLS,
  COMPACT_WEB_BROWSING_GUIDANCE,
  MAX_WEB_AGENT_ROUNDS,
  NEARBY_PLACE_GUIDANCE,
  WEB_AGENT_PROMPT_RESERVE_TOKENS,
  WEB_BROWSING_GUIDANCE,
} from '../../../constants/tool-calling';
import { LARGE_CONTEXT_WINDOW_TOKENS } from '../../../constants/context-window';
import type { AgentPage } from '../../../utils/web/agent/agentPage';
import { createAppBrowsingTools } from '../../../utils/web/agent/appBrowsing';
import {
  checkBeforeAnswering,
  asksToCompute,
  searchInsteadOfAnswering,
  COMPACT_BROWSING_LIMITS,
  FULL_BROWSING_LIMITS,
} from '../../../utils/web/agent/browsingTools';
import type { RenderPage } from '../../../utils/web/agent/pageLoader';
import type { WebSearchResult } from '../../../utils/web/types';
import { webViewPageRenderer } from '../../../utils/web/agent/pageRenderer';
import { sourcesFromPages } from '../../../utils/web/agent/agentSources';
import {
  asksAboutSomethingNearby,
  placeIsUnknown,
} from '../../../utils/web/agent/nearbyQuestion';
import { earlierFiguresNote } from '../../../utils/web/agent/earlierFigures';
import { resolveCurrencyQuote } from '../../../utils/web/resolvers/currencyQuote';

export interface ToolTurnParams {
  question: string;
  chatId: number;
  model: Model | null;
  thinkingEnabled: boolean;
  imagePath?: string;
  webSearchEnabled: boolean;
  searchWeb: (query: string, signal?: AbortSignal) => Promise<string>;
  searchDocuments?: (query: string, signal?: AbortSignal) => Promise<string>;
  renderPage?: RenderPage;
  readWeb?: (query: string, signal?: AbortSignal) => Promise<WebSearchResult[]>;
  onPageRead?: (page: AgentPage) => void;
  windowTokens?: number;
  earlierUserMessages?: string[];
  earlierAnswers?: string[];
}

export const browsesCompactly = (windowTokens?: number): boolean =>
  windowTokens !== undefined && windowTokens < LARGE_CONTEXT_WINDOW_TOKENS;

const toolsAllowedThisTurn = ({
  model,
  thinkingEnabled,
  imagePath,
}: Pick<ToolTurnParams, 'model' | 'thinkingEnabled' | 'imagePath'>): boolean =>
  useSettingsStore.getState().toolCallingEnabled &&
  isToolCallingReady(model) &&
  !thinkingEnabled &&
  !imagePath;

const searchOtherChats = (chatId: number) => async (query: string) => {
  const db = useLLMStore.getState().db;
  if (!db) return 'Earlier chats are not available right now.';
  const messages = await getMessagesFromOtherChats(
    db,
    chatId,
    CONVERSATION_SEARCH_POOL
  );
  return describeConversationHits(
    query,
    searchConversationMessages(query, messages)
  );
};

const convertCurrencyOnline = async (
  amount: number,
  from: string,
  to: string,
  signal?: AbortSignal
) =>
  (await resolveCurrencyQuote(`${amount} ${from} to ${to}`, { signal }))?.text;

export const chatToolsForTurn = (
  params: ToolTurnParams
): ChatToolSet | undefined => {
  if (!toolsAllowedThisTurn(params)) return undefined;
  const online = params.webSearchEnabled && isWebSearchReady(params.model);
  const pagesRead: AgentPage[] = [];
  const compact = browsesCompactly(params.windowTokens);
  const all = createChatTools({
    now: () => new Date(),
    question: params.question,
    readDeviceStatus,
    searchWeb: online ? params.searchWeb : undefined,
    browsing: online
      ? createAppBrowsingTools({
          goal: params.question,
          readSearch: params.readWeb,
          render:
            params.renderPage ??
            ((url, signal) => webViewPageRenderer.render(url, signal)),
          press: params.renderPage
            ? undefined
            : (pageUrl, button, signal) =>
                webViewPageRenderer.press(pageUrl, button, signal),
          onPageRead: (page) => {
            pagesRead.push(page);
            params.onPageRead?.(page);
          },
          limits: compact ? COMPACT_BROWSING_LIMITS : FULL_BROWSING_LIMITS,
        })
      : undefined,
    searchDocuments: params.searchDocuments,
    searchConversations: searchOtherChats(params.chatId),
    convertCurrency: online ? convertCurrencyOnline : undefined,
    actions: deviceActions(),
  });
  const timeFollowUp = continuesTimeQuestion(
    params.question,
    params.earlierUserMessages
  );
  const tools = selectToolsForTurn(
    params.question,
    {
      hasDocuments: !!params.searchDocuments,
      webEnabled: online,
      continuesTimeQuestion: timeFollowUp,
      computes: online && asksToCompute(params.question),
    },
    all.tools
  );
  if (tools.length === 0) return undefined;
  const browses = tools.some((tool) => tool.schema.name === 'open_page');
  if (!browses) return { ...all, tools };
  if (placeIsUnknown(params.question, params.earlierUserMessages)) {
    return {
      tools: [],
      guidance: NEARBY_PLACE_GUIDANCE,
      maxRounds: 0,
    };
  }
  const offered = compact
    ? tools.filter((tool) => COMPACT_WEB_AGENT_TOOLS.includes(tool.schema.name))
    : tools;
  const convertsTime =
    offered.some((tool) => tool.schema.name === 'convert_time') &&
    (timeFollowUp || needsTimeConversion(params.question));
  return {
    tools: offered,
    guidance: [
      all.guidance,
      compact ? COMPACT_WEB_BROWSING_GUIDANCE : WEB_BROWSING_GUIDANCE,
      ...(asksAboutSomethingNearby(params.question)
        ? [NEARBY_PLACE_GUIDANCE]
        : []),
      ...(asksToCompute(params.question)
        ? [earlierFiguresNote(params.earlierAnswers ?? [])]
        : []),
    ]
      .filter(Boolean)
      .join('\n\n'),
    maxRounds: compact ? COMPACT_WEB_AGENT_ROUNDS : MAX_WEB_AGENT_ROUNDS,
    promptReserveTokens: compact
      ? COMPACT_WEB_AGENT_PROMPT_RESERVE_TOKENS
      : WEB_AGENT_PROMPT_RESERVE_TOKENS,
    beforeAnswer: checkBeforeAnswering(params.question, { convertsTime }),
    callInstead: searchInsteadOfAnswering(
      params.question,
      params.earlierUserMessages,
      { convertsTime }
    ),
    readSources: (answer) => sourcesFromPages(pagesRead, answer),
  };
};
