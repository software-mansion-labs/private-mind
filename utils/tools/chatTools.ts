import { TOOL_USE_GUIDANCE } from '../../constants/tool-calling';
import type { ToolConfirmationRequest } from '../../store/toolConfirmationStore';
import type { SourceDocument } from '../../database/chatRepository';
import type { LLMToolCall } from '../../types/llmMessage';
import { calculate } from './calculator';
import { convertTime } from './timeZones';
import { stringArgument } from './toolArguments';
import { createKnowledgeTools, type KnowledgeToolDeps } from './knowledgeTools';
import { createActionTools, type ActionToolDeps } from './actionTools';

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

export type ToolConfirmation = ToolConfirmationRequest | { error: string };

export interface ChatTool {
  schema: ToolSchema;
  label: string;
  kind: ToolKind;
  maxResultChars?: number;
  repeatable?: boolean;
  preview?: (args: Record<string, unknown>) => string | undefined;
  confirmation?: (args: Record<string, unknown>) => ToolConfirmation;
  execute: (
    args: Record<string, unknown>,
    signal?: AbortSignal
  ) => Promise<string>;
}

export interface ChatToolSet {
  tools: ChatTool[];
  guidance: string;
  maxRounds?: number;
  readSources?: (answer?: string) => SourceDocument[];
  promptReserveTokens?: number;
  beforeAnswer?: (
    uses: { name: string; status: string; argument?: string }[]
  ) => string | null;
  callInstead?: (
    uses: { name: string; status: string }[]
  ) => LLMToolCall | null;
}

export interface DeviceStatus {
  batteryLevel: number | null;
  charging: boolean | null;
  freeStorageBytes: number | null;
  totalStorageBytes: number | null;
}

export interface ChatToolDeps extends KnowledgeToolDeps {
  now: () => Date;
  question?: string;
  readDeviceStatus: () => Promise<DeviceStatus>;
  searchWeb?: (query: string, signal?: AbortSignal) => Promise<string>;
  browsing?: ChatTool[];
  actions?: ActionToolDeps;
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const BYTES_PER_GB = 1024 ** 3;
const WEB_RESULT_MAX_CHARS = 3000;
const MINUTES_PER_HOUR = 60;

const twoDigits = (value: number) => String(value).padStart(2, '0');

const utcOffsetOf = (date: Date): string => {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const hours = Math.floor(Math.abs(offset) / MINUTES_PER_HOUR);
  const minutes = Math.abs(offset) % MINUTES_PER_HOUR;
  return `UTC${sign}${twoDigits(hours)}:${twoDigits(minutes)}`;
};

export const describeDateTime = (date: Date): string =>
  `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]} ` +
  `${date.getFullYear()} (${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-` +
  `${twoDigits(date.getDate())}), local time ${twoDigits(date.getHours())}:` +
  `${twoDigits(date.getMinutes())}, ${utcOffsetOf(date)}`;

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

const timeConversionTool = (deps: ChatToolDeps): ChatTool => ({
  label: 'Checked the time there',
  kind: 'info',
  schema: {
    name: 'convert_time',
    description: 'Time in another city, also after a flight.',
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'target city' },
        from: { type: 'string', description: 'city of the time' },
        time: { type: 'string', description: '15:00' },
        duration: { type: 'string', description: '7h' },
      },
      required: ['to'],
    },
  },
  execute: async (args) => {
    const to = stringArgument(args, 'to');
    if (!to) return 'Error: convert_time needs a "to" argument.';
    return convertTime(
      {
        to,
        from: stringArgument(args, 'from'),
        time: stringArgument(args, 'time'),
        duration: stringArgument(args, 'duration'),
      },
      deps.now(),
      deps.question
    );
  },
});

const calculatorTool: ChatTool = {
  label: 'Calculated',
  kind: 'info',
  schema: {
    name: 'calculate',
    description:
      'Evaluate an arithmetic expression exactly. Supports + - * / ^ % ( ) sqrt round.',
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

const webSearchTool = (
  searchWeb: NonNullable<ChatToolDeps['searchWeb']>
): ChatTool => ({
  label: 'Searched the web',
  kind: 'info',
  maxResultChars: WEB_RESULT_MAX_CHARS,
  schema: {
    name: 'web_search',
    description: 'Search the web for current facts. Returns page excerpts.',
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
    timeConversionTool(deps),
    ...(deps.browsing ??
      (deps.searchWeb ? [webSearchTool(deps.searchWeb)] : [])),
    ...createKnowledgeTools(deps),
    ...(deps.actions ? createActionTools(deps.actions) : []),
  ],
  guidance: TOOL_USE_GUIDANCE,
});

export const toolSchemasOf = (toolSet: ChatToolSet): ToolSchema[] =>
  toolSet.tools.map((tool) => tool.schema);
