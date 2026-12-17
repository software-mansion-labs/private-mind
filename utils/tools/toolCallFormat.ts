import {
  MAX_TOOL_CALLS_PER_ROUND,
  TOOL_CALL_CLOSE,
  TOOL_CALL_OPEN,
} from '../../constants/tool-calling';
import type { LLMToolCall } from '../../types/llmMessage';

export type ParsedToolCalls =
  | { kind: 'none' }
  | { kind: 'calls'; calls: LLMToolCall[]; text: string }
  | { kind: 'malformed'; raw: string };

const TOOL_CALL_BLOCK = new RegExp(
  `${TOOL_CALL_OPEN}([\\s\\S]*?)(?:${TOOL_CALL_CLOSE}|$)`,
  'g'
);
const XML_FUNCTION = /<function=([^>\n]+)>([\s\S]*?)(?:<\/function>|$)/;
const XML_PARAMETER = /<parameter=([^>\n]+)>\n?([\s\S]*?)\n?<\/parameter>/g;
const TOOL_NAME = /^[A-Za-z_][\w.-]{0,63}$/;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parseXmlCall = (body: string): LLMToolCall | null => {
  const fn = XML_FUNCTION.exec(body);
  if (!fn) return null;
  const name = fn[1].trim();
  const args: Record<string, unknown> = {};
  for (const parameter of fn[2].matchAll(XML_PARAMETER)) {
    args[parameter[1].trim()] = parameter[2];
  }
  return { name, arguments: args };
};

const jsonArguments = (value: unknown): Record<string, unknown> | null => {
  if (value === undefined) return {};
  if (isPlainObject(value)) return value;
  if (typeof value !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const parseJsonCall = (body: string): LLMToolCall | null => {
  try {
    const parsed: unknown = JSON.parse(body.trim());
    if (!isPlainObject(parsed)) return null;
    const name = parsed.name ?? parsed.function;
    if (typeof name !== 'string') return null;
    const args = jsonArguments(parsed.arguments ?? parsed.parameters);
    return args ? { name: name.trim(), arguments: args } : null;
  } catch {
    return null;
  }
};

const parseCallBody = (body: string): LLMToolCall | null => {
  const call = body.includes('<function=')
    ? parseXmlCall(body)
    : parseJsonCall(body);
  return call && TOOL_NAME.test(call.name) ? call : null;
};

const THINK_CLOSE = '</think>';

const afterLastThought = (response: string): string => {
  const end = response.lastIndexOf(THINK_CLOSE);
  if (end === -1) return response;
  const rest = response.slice(end + THINK_CLOSE.length);
  return rest.includes(TOOL_CALL_OPEN) ? rest : response;
};

const ORPHANED_CALL_CLOSE = /<\/(?:tool_call|function|parameter)>/;
const WHOLE_REPLY_JSON_CALL =
  /^\s*(?:```(?:json)?\s*)?(\{[\s\S]*\})\s*(?:```)?\s*$/;

const wholeReplyJsonCall = (response: string): LLMToolCall | null => {
  const body = WHOLE_REPLY_JSON_CALL.exec(response)?.[1];
  if (!body) return null;
  const call = parseJsonCall(body);
  return call && TOOL_NAME.test(call.name) ? call : null;
};

export const parseToolCalls = (written: string): ParsedToolCalls => {
  const response = afterLastThought(written);
  const start = response.indexOf(TOOL_CALL_OPEN);
  if (start === -1) {
    const bare = wholeReplyJsonCall(response);
    if (bare) return { kind: 'calls', calls: [bare], text: '' };
    const orphan = ORPHANED_CALL_CLOSE.exec(response);
    return orphan
      ? { kind: 'malformed', raw: response.slice(orphan.index) }
      : { kind: 'none' };
  }
  const calls: LLMToolCall[] = [];
  for (const block of response.slice(start).matchAll(TOOL_CALL_BLOCK)) {
    const call = parseCallBody(block[1]);
    if (!call) return { kind: 'malformed', raw: response.slice(start) };
    calls.push(call);
  }
  if (calls.length === 0) {
    return { kind: 'malformed', raw: response.slice(start) };
  }
  return {
    kind: 'calls',
    calls: calls.slice(0, MAX_TOOL_CALLS_PER_ROUND),
    text: response.slice(0, start).trim(),
  };
};

export const withoutToolCallMarkup = (response: string): string => {
  const start = response.indexOf(TOOL_CALL_OPEN);
  return start === -1 ? response : response.slice(0, start).trimEnd();
};

export interface ToolCallGate {
  push: (text: string) => string;
  finish: () => string;
  sawToolCall: () => boolean;
}

const partialMarkerLength = (text: string): number => {
  const longest = Math.min(text.length, TOOL_CALL_OPEN.length - 1);
  for (let length = longest; length > 0; length -= 1) {
    if (text.endsWith(TOOL_CALL_OPEN.slice(0, length))) return length;
  }
  return 0;
};

export const createToolCallGate = (): ToolCallGate => {
  let held = '';
  let blocked = false;
  let emittedAny = false;

  const emit = (text: string): string => {
    if (!emittedAny && !text.trim()) return '';
    emittedAny = true;
    return text;
  };

  return {
    push: (text) => {
      if (blocked) return '';
      held += text;
      const markerAt = held.indexOf(TOOL_CALL_OPEN);
      if (markerAt !== -1) {
        blocked = true;
        const before = held.slice(0, markerAt);
        held = '';
        return emit(before);
      }
      const releasable = held.length - partialMarkerLength(held);
      const out = held.slice(0, releasable);
      if (!emittedAny && !out.trim()) return '';
      held = held.slice(releasable);
      return emit(out);
    },
    finish: () => {
      if (blocked) return '';
      const out = held;
      held = '';
      return emit(out);
    },
    sawToolCall: () => blocked,
  };
};
