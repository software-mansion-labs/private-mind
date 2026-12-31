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
  type ChatTool,
  type ChatToolSet,
} from '../../../utils/tools/chatTools';
import { toolsOfGroups } from '../../../constants/tool-groups';
import {
  CONVERSATION_SEARCH_POOL,
  describeConversationHits,
  searchConversationMessages,
} from '../../../utils/tools/conversationSearch';
import { deviceActions } from '../../../utils/tools/deviceActions';
import {
  deviceCalendar,
  deviceContacts,
} from '../../../utils/tools/devicePersonal';
import { deviceMessages } from '../../../utils/tools/deviceMessages';
import { devicePhoneControls } from '../../../utils/tools/devicePhoneControls';
import { hasMemoryForWebSearch } from '../../../utils/modelCompatibility';
import { readDeviceStatus } from '../../../utils/tools/deviceStatus';
import {
  inCatalogOrder,
  selectToolsForTurn,
} from '../../../utils/tools/toolSelection';
import { toolPromptLayout } from '../../../constants/tool-calling';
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
}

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

export const previousQuestionIn = (chatId: number): string | undefined => {
  const { activeChatId, activeChatMessages } = useLLMStore.getState();
  if (activeChatId !== chatId) return undefined;
  const userTurns = activeChatMessages.filter(
    (message) => message.role === 'user'
  );
  return userTurns.at(-2)?.content;
};

const UNFINISHED_TOOL_STATUSES = new Set(['cancelled', 'error']);
const ASKS_AT_THE_END = /[?？]\s*$/;

export const previousAnswerIn = (chatId: number) => {
  const { activeChatId, activeChatMessages } = useLLMStore.getState();
  if (activeChatId !== chatId) return undefined;
  return activeChatMessages
    .slice(0, -1)
    .findLast((message) => message.role === 'assistant' && !!message.content);
};

export const toolsUsedInPreviousAnswer = (chatId: number): string[] =>
  previousAnswerIn(chatId)?.retrievalStats?.tools?.map((tool) => tool.name) ??
  [];

const convertCurrencyOnline = async (
  amount: number,
  from: string,
  to: string,
  signal?: AbortSignal
) =>
  (await resolveCurrencyQuote(`${amount} ${from} to ${to}`, { signal }))?.text;

const withoutDisabledToolGroups = (tools: ChatTool[]): ChatTool[] => {
  const disabled = toolsOfGroups(
    useSettingsStore.getState().disabledToolGroups
  );
  return tools.filter((tool) => !disabled.has(tool.schema.name));
};

const noDocumentsInThisChat = async () =>
  'No documents are attached to this chat.';

export const chatToolsForTurn = (
  params: ToolTurnParams
): ChatToolSet | undefined => {
  if (!toolsAllowedThisTurn(params)) return undefined;
  const webReady =
    isWebSearchReady(params.model) && hasMemoryForWebSearch(params.model);
  const online = params.webSearchEnabled && webReady;
  const webOnRequest = !params.webSearchEnabled && webReady;
  const all = createChatTools({
    now: () => new Date(),
    readDeviceStatus,
    searchWeb: online || webOnRequest ? params.searchWeb : undefined,
    webSearchNeedsConsent: webOnRequest,
    searchDocuments:
      params.searchDocuments ??
      (toolPromptLayout.stablePrefix ? noDocumentsInThisChat : undefined),
    searchConversations: searchOtherChats(params.chatId),
    convertCurrency: online ? convertCurrencyOnline : undefined,
    actions: deviceActions(),
    calendar: deviceCalendar(),
    contacts: deviceContacts(),
    messages: deviceMessages(),
    phone: devicePhoneControls(),
  });
  const offered = withoutDisabledToolGroups(all.tools);
  const previousAnswer = previousAnswerIn(params.chatId);
  const tools = selectToolsForTurn(
    params.question,
    {
      hasDocuments: !!params.searchDocuments,
      webEnabled: online,
      webOnRequest,
      previousTools: toolsUsedInPreviousAnswer(params.chatId),
      previousQuestion: previousQuestionIn(params.chatId),
      previousAnswerAsked: ASKS_AT_THE_END.test(
        previousAnswer?.content.trim() ?? ''
      ),
      previousToolsUnfinished: !!previousAnswer?.retrievalStats?.tools?.some(
        (use) => UNFINISHED_TOOL_STATUSES.has(use.status)
      ),
      previousToolsSucceeded: !!previousAnswer?.retrievalStats?.tools?.some(
        (use) => use.status === 'ok'
      ),
    },
    offered
  );
  if (tools.length === 0) return undefined;
  if (toolPromptLayout.stablePrefix) {
    return {
      ...all,
      tools: inCatalogOrder(offered),
      allowed: tools.map((tool) => tool.schema.name),
    };
  }
  return { ...all, tools };
};
