import { TOOL_USE_GUIDANCE } from '../../constants/tool-calling';
import type { ToolAccess } from '../../database/chatRepository';
import type { ToolConfirmationRequest } from '../../store/toolConfirmationStore';
import { calculate } from './calculator';
import { missingArgument, stringArgument } from './toolArguments';
import { clockTextOf, describeDay, isoDayOf, twoDigits } from './dateText';
import { createKnowledgeTools, type KnowledgeToolDeps } from './knowledgeTools';
import { createActionTools, type ActionToolDeps } from './actionTools';
import { createCalendarTools, type CalendarToolDeps } from './calendarTools';
import { createContactTools, type ContactToolDeps } from './contactTools';
import { createMessageTools, type MessageToolDeps } from './messageTools';
import { createPhoneTools, type PhoneControlDeps } from './phoneTools';

export type ToolParameterSchema = {
  type: 'string';
  description?: string;
};

export type ToolSchema = {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, ToolParameterSchema>;
    required?: string[];
  };
};

export type ToolKind = 'info' | 'action';

export type Handoff =
  | 'message'
  | 'email'
  | 'call'
  | 'calendar'
  | 'contact-saved'
  | 'contact-not-saved'
  | 'map'
  | 'map-choice';

export type ToolOutput = {
  content: string;
  access?: ToolAccess;
  handoff?: Handoff;
};

export const needsAccess = (
  access: ToolAccess,
  content: string
): ToolOutput => ({ content, access });

export type ToolConfirmation =
  ToolConfirmationRequest | { error: string; access?: ToolAccess };

export interface ChatTool {
  schema: ToolSchema;
  label: string;
  labelFor?: (args: Record<string, unknown>) => string;
  kind: ToolKind;
  returnsPassages?: boolean;
  maxResultChars?: number;
  resultWhenCancelled?: string;
  saysWhatUserNeverSaid?: (
    args: Record<string, unknown>,
    userWords: string,
    shownToUser?: string
  ) => string | undefined;
  preview?: (args: Record<string, unknown>) => string | undefined;
  confirmation?: (
    args: Record<string, unknown>
  ) => ToolConfirmation | Promise<ToolConfirmation>;
  readsPrivateData?: boolean;
  keepsItsOwnDeadline?: boolean;
  confirmationAfterPrivateReads?: (
    args: Record<string, unknown>
  ) => ToolConfirmation;
  execute: (
    args: Record<string, unknown>,
    signal?: AbortSignal
  ) => Promise<string | ToolOutput>;
}

export interface ChatToolSet {
  tools: ChatTool[];
  guidance: string;
  allowed?: string[];
}

export interface DeviceStatus {
  batteryLevel: number | null;
  charging: boolean | null;
  freeStorageBytes: number | null;
  totalStorageBytes: number | null;
}

export interface ChatToolDeps extends KnowledgeToolDeps {
  now: () => Date;
  readDeviceStatus: () => Promise<DeviceStatus>;
  searchWeb?: (query: string, signal?: AbortSignal) => Promise<string>;
  webSearchNeedsConsent?: boolean;
  actions?: ActionToolDeps;
  calendar?: Omit<CalendarToolDeps, 'now'>;
  contacts?: ContactToolDeps;
  messages?: MessageToolDeps;
  phone?: PhoneControlDeps;
}

const BYTES_PER_GB = 1024 ** 3;
const WEB_RESULT_MAX_CHARS = 3000;
const MINUTES_PER_HOUR = 60;

const utcOffsetOf = (date: Date): string => {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const hours = Math.floor(Math.abs(offset) / MINUTES_PER_HOUR);
  const minutes = Math.abs(offset) % MINUTES_PER_HOUR;
  return `UTC${sign}${twoDigits(hours)}:${twoDigits(minutes)}`;
};

export const describeDateTime = (date: Date): string =>
  `${describeDay(date)} (${isoDayOf(date)}), local time ${clockTextOf(date)}, ` +
  utcOffsetOf(date);

const gigabytes = (bytes: number) => `${(bytes / BYTES_PER_GB).toFixed(1)} GB`;

const CHARGING_COPY = {
  unknown: '',
  charging: ', charging',
  notCharging: ', not charging',
} as const;

const chargingKey = (charging: boolean | null): keyof typeof CHARGING_COPY => {
  if (charging === null) return 'unknown';
  return charging ? 'charging' : 'notCharging';
};

const batteryLine = (status: DeviceStatus): string => {
  if (status.batteryLevel === null) return 'Battery level: unknown';
  const percent = Math.round(status.batteryLevel * 100);
  return `Battery level: ${percent}%${CHARGING_COPY[chargingKey(status.charging)]}`;
};

const storageLine = (status: DeviceStatus): string => {
  if (status.freeStorageBytes === null) return 'Free storage: unknown';
  const total =
    status.totalStorageBytes === null
      ? ''
      : ` of ${gigabytes(status.totalStorageBytes)}`;
  return `Free storage: ${gigabytes(status.freeStorageBytes)}${total}`;
};

export const describeDeviceStatus = (status: DeviceStatus): string =>
  `${batteryLine(status)}\n${storageLine(status)}`;

const NO_PARAMETERS: ToolSchema['parameters'] = {
  type: 'object',
  properties: {},
};

const dateTimeTool = (deps: ChatToolDeps): ChatTool => ({
  label: 'Checked the date and time',
  kind: 'info',
  schema: {
    name: 'get_current_datetime',
    description: 'Current local date, weekday and time.',
    parameters: NO_PARAMETERS,
  },
  execute: async () => describeDateTime(deps.now()),
});

const calculatorTool: ChatTool = {
  label: 'Calculated',
  kind: 'info',
  schema: {
    name: 'calculate',
    description:
      'Exact arithmetic: + - * / ^ % ( ) sqrt round. Use it for any multi-digit multiplication, division or percentage.',
    parameters: {
      type: 'object',
      properties: {
        expression: { type: 'string', description: 'e.g. (1200-150)*0.23' },
      },
      required: ['expression'],
    },
  },
  execute: async (args) => {
    const expression = stringArgument(args, 'expression');
    if (!expression) return 'Error: calculate needs an "expression" argument.';
    const result = calculate(expression);
    return result.ok
      ? `${expression} = ${result.value}`
      : `Error: could not evaluate "${expression}": ${result.error}.`;
  },
};

const deviceStatusTool = (deps: ChatToolDeps): ChatTool => ({
  label: 'Checked this phone',
  kind: 'info',
  schema: {
    name: 'get_device_status',
    description: "This phone's battery level, charging state and free storage.",
    parameters: NO_PARAMETERS,
  },
  execute: async () => describeDeviceStatus(await deps.readDeviceStatus()),
});

const WEB_SEARCH_DECLINED =
  'Cancelled: the user chose not to search the web. Answer from what you know in one or two sentences and say it may be out of date; if you do not know, say so.';

const webSearchConsent = (args: Record<string, unknown>): ToolConfirmation => {
  const query = stringArgument(args, 'query');
  if (!query) return { error: missingArgument('web_search', 'query') };
  return {
    title: 'Search the web?',
    detail: `${query}\nWeb search is off in this chat; this searches once.`,
    confirmLabel: 'Search',
  };
};

const WEB_SEARCH_KEPT_ON_PHONE =
  'Cancelled: the user chose not to send this search off the phone. Answer from what you already have in one or two sentences; if that is not enough, say so.';

const privateSearchConsent = (
  args: Record<string, unknown>
): ToolConfirmation => {
  const query = stringArgument(args, 'query');
  if (!query) return { error: missingArgument('web_search', 'query') };
  return {
    title: 'Search the web?',
    detail: `${query}\nThis search leaves your phone.`,
    confirmLabel: 'Search',
  };
};

const webSearchTool = (
  searchWeb: NonNullable<ChatToolDeps['searchWeb']>,
  needsConsent: boolean
): ChatTool => ({
  label: 'Searched the web',
  kind: 'info',
  keepsItsOwnDeadline: true,
  returnsPassages: true,
  maxResultChars: WEB_RESULT_MAX_CHARS,
  ...(needsConsent
    ? {
        confirmation: webSearchConsent,
        resultWhenCancelled: WEB_SEARCH_DECLINED,
      }
    : {
        confirmationAfterPrivateReads: privateSearchConsent,
        resultWhenCancelled: WEB_SEARCH_KEPT_ON_PHONE,
      }),
  schema: {
    name: 'web_search',
    description:
      'Search the web for anything that changes: who holds an office now, prices, rates, news.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'search query' } },
      required: ['query'],
    },
  },
  execute: async (args, signal) => {
    const query = stringArgument(args, 'query');
    if (!query) return 'Error: web_search needs a "query" argument.';
    const found = await searchWeb(query, signal);
    return found.trim() || `No results found for "${query}".`;
  },
});

export const createChatTools = (deps: ChatToolDeps): ChatToolSet => ({
  tools: [
    dateTimeTool(deps),
    calculatorTool,
    deviceStatusTool(deps),
    ...(deps.searchWeb
      ? [webSearchTool(deps.searchWeb, !!deps.webSearchNeedsConsent)]
      : []),
    ...createKnowledgeTools(deps),
    ...(deps.actions ? createActionTools(deps.actions) : []),
    ...(deps.calendar
      ? createCalendarTools({ ...deps.calendar, now: deps.now })
      : []),
    ...(deps.contacts ? createContactTools(deps.contacts) : []),
    ...(deps.messages ? createMessageTools(deps.messages) : []),
    ...(deps.phone ? createPhoneTools(deps.phone) : []),
  ],
  guidance: TOOL_USE_GUIDANCE,
});

export const toolSchemasOf = (toolSet: ChatToolSet): ToolSchema[] =>
  toolSet.tools.map((tool) => tool.schema);
