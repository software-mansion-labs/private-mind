import { ECB_CURRENCY_CODES } from '../../constants/web-quotes';
import type { ChatTool } from './chatTools';
import { missingArgument, stringArgument } from './toolArguments';
import { convertUnits, parseQuantity } from './unitConversion';

export interface KnowledgeToolDeps {
  searchDocuments?: (query: string, signal?: AbortSignal) => Promise<string>;
  searchConversations?: (query: string) => Promise<string>;
  convertCurrency?: (
    amount: number,
    from: string,
    to: string,
    signal?: AbortSignal
  ) => Promise<string | undefined>;
}

const DOCUMENT_RESULT_MAX_CHARS = 2500;
const POUND_STERLING = 'GBP';
const CONVERSATION_RESULT_MAX_CHARS = 2000;

const CURRENCY_CODES: ReadonlySet<string> = new Set(ECB_CURRENCY_CODES);

const CURRENCY_NAMES: Record<string, string> = {
  'euro': 'EUR',
  'euros': 'EUR',
  '€': 'EUR',
  'dollar': 'USD',
  'dollars': 'USD',
  '$': 'USD',
  'zloty': 'PLN',
  'złoty': 'PLN',
  'zlotys': 'PLN',
  'złotych': 'PLN',
  'zł': 'PLN',
  'zlote': 'PLN',
  'złote': 'PLN',
  'polish zloty': 'PLN',
  'polish złoty': 'PLN',
  'us dollar': 'USD',
  'us dollars': 'USD',
  'indian rupee': 'INR',
  'indian rupees': 'INR',
  'pound sterling': 'GBP',
  '£': 'GBP',
  'rupee': 'INR',
  'rupees': 'INR',
  '₹': 'INR',
  'yen': 'JPY',
  'franc': 'CHF',
  'francs': 'CHF',
};

export const currencyCodeOf = (raw: string): string | undefined => {
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();
  if (CURRENCY_CODES.has(upper)) return upper;
  return CURRENCY_NAMES[trimmed.toLowerCase()];
};

const searchDocumentsTool = (
  searchDocuments: NonNullable<KnowledgeToolDeps['searchDocuments']>
): ChatTool => ({
  label: 'Searched your documents',
  kind: 'info',
  readsPrivateData: true,
  returnsPassages: true,
  maxResultChars: DOCUMENT_RESULT_MAX_CHARS,
  schema: {
    name: 'search_documents',
    description:
      'Search the documents attached to this chat. Returns excerpts.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'what to find' } },
      required: ['query'],
    },
  },
  execute: async (args, signal) => {
    const query = stringArgument(args, 'query');
    if (!query) return missingArgument('search_documents', 'query');
    const found = await searchDocuments(query, signal);
    return found.trim() || `The documents say nothing about "${query}".`;
  },
});

const searchConversationsTool = (
  searchConversations: NonNullable<KnowledgeToolDeps['searchConversations']>
): ChatTool => ({
  label: 'Searched earlier chats',
  kind: 'info',
  readsPrivateData: true,
  returnsPassages: true,
  maxResultChars: CONVERSATION_RESULT_MAX_CHARS,
  schema: {
    name: 'search_conversations',
    description: "Search the user's earlier chats on this phone.",
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'topic or name' } },
      required: ['query'],
    },
  },
  execute: async (args) => {
    const query = stringArgument(args, 'query');
    if (!query) return missingArgument('search_conversations', 'query');
    return searchConversations(query);
  },
});

const convertCurrencyWith = async (
  convertCurrency: KnowledgeToolDeps['convertCurrency'],
  amount: number,
  from: string,
  to: string,
  signal?: AbortSignal
): Promise<string> => {
  if (!convertCurrency) {
    return 'Error: currency conversion needs live rates; turn on Web in this chat.';
  }
  const converted = await convertCurrency(amount, from, to, signal);
  return converted ?? `Error: no exchange rate found for ${from} to ${to}.`;
};

const convertUnitsTool = (deps: KnowledgeToolDeps): ChatTool => ({
  label: 'Converted',
  kind: 'info',
  preview: ({ value, from, to }) =>
    [value, from, to].every((part) => typeof part === 'string' && part.trim())
      ? `${String(value).trim()} ${String(from).trim()} → ${String(to).trim()}`
      : undefined,
  schema: {
    name: 'convert_units',
    description: 'Convert a quantity between units or currencies.',
    parameters: {
      type: 'object',
      properties: {
        value: { type: 'string' },
        from: { type: 'string', description: 'e.g. km, °F, EUR' },
        to: { type: 'string', description: 'e.g. mi, °C, PLN' },
      },
      required: ['value', 'from', 'to'],
    },
  },
  execute: async (args, signal) => {
    const rawValue = stringArgument(args, 'value');
    const from = stringArgument(args, 'from');
    const to = stringArgument(args, 'to');
    if (!rawValue) return missingArgument('convert_units', 'value');
    if (!from) return missingArgument('convert_units', 'from');
    if (!to) return missingArgument('convert_units', 'to');
    const value = parseQuantity(rawValue);
    if (value === undefined) return `Error: "${rawValue}" is not a number.`;
    const fromCurrency = currencyCodeOf(from);
    const toCurrency = currencyCodeOf(to);
    if (fromCurrency && toCurrency) {
      return convertCurrencyWith(
        deps.convertCurrency,
        value,
        fromCurrency,
        toCurrency,
        signal
      );
    }
    const poundWeight =
      (fromCurrency ?? toCurrency) === POUND_STERLING
        ? convertUnits(
            value,
            fromCurrency ? 'lb' : from,
            toCurrency ? 'lb' : to
          )
        : undefined;
    if (poundWeight?.ok) {
      return `${value} ${poundWeight.from} = ${poundWeight.value} ${poundWeight.to}`;
    }
    if (fromCurrency || toCurrency) {
      return `Error: "${fromCurrency ? to : from}" is not a currency I know; use ISO codes such as EUR, USD or PLN.`;
    }
    const result = convertUnits(value, from, to);
    return result.ok
      ? `${value} ${result.from} = ${result.value} ${result.to}`
      : `Error: ${result.error}.`;
  },
});

export const createKnowledgeTools = (deps: KnowledgeToolDeps): ChatTool[] => [
  ...(deps.searchDocuments ? [searchDocumentsTool(deps.searchDocuments)] : []),
  ...(deps.searchConversations
    ? [searchConversationsTool(deps.searchConversations)]
    : []),
  convertUnitsTool(deps),
];
