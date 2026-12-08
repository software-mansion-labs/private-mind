import { MAX_TOOL_CALLS_PER_ROUND } from '../../constants/tool-calling';
import type { LLMToolCall } from '../../types/llmMessage';
import type { ChatTool, ChatToolSet } from './chatTools';

const FENCED_BLOCK = /```([\w-]*)[ \t]*\n?([\s\S]*?)```/g;
const ESCAPE = /[.*+?^${}()|[\]\\]/g;
const THINKING_BLOCK = /<think>[\s\S]*?<\/think>/g;

export const withoutClosedThinking = (text: string): string =>
  text.replace(THINKING_BLOCK, '');
const CALL_MARKER = /<\|[a-z_]+\|?>|<[a-z_]+\|>/g;
const KEYED_CALL = /^call:([A-Za-z_][\w.-]*)\{([\s\S]*)\}$/;
const NEXT_KEYED_CALL = /(?=call:[A-Za-z_][\w.-]*\{)/;
const PYTHONIC_CALL_START = /^\[?\s*([A-Za-z_][\w.-]*)\(/;
const KEYWORD_ARGUMENT =
  /([A-Za-z_]\w*)\s*=\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^,]+)/g;
const STRING_DELIMITER = /<\|"\|>/g;
const WRAPPING_QUOTES = /^(["'])([\s\S]*)\1$/;

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parseObject = (text: string): JsonObject | null => {
  try {
    const value: unknown = JSON.parse(text.trim());
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
};

const isNamedInText = (name: string, text: string): boolean => {
  const escaped = name.replace(ESCAPE, '\\$&');
  if (new RegExp(`\`${escaped}\``).test(text)) return true;
  return name.includes('_') && new RegExp(`\\b${escaped}\\b`).test(text);
};

export const mentionedToolNames = (
  text: string,
  toolSet: ChatToolSet
): Set<string> =>
  new Set(
    toolSet.tools
      .map((tool) => tool.schema.name)
      .filter((name) => isNamedInText(name, text))
  );

const callNamedInBlock = (
  language: string,
  body: string,
  names: Set<string>
): LLMToolCall | null => {
  if (language === 'tool_call') {
    const [first = '', ...rest] = body.trim().split('\n');
    const args = rest.join('\n').trim() ? parseObject(rest.join('\n')) : {};
    return names.has(first.trim()) && args
      ? { name: first.trim(), arguments: args }
      : null;
  }
  const object = parseObject(body);
  const rawName =
    object?.name ?? object?.tool ?? object?.function ?? object?.tool_call;
  if (typeof rawName !== 'string' || !names.has(rawName.trim())) return null;
  const args = object?.arguments ?? object?.parameters ?? {};
  return isObject(args) ? { name: rawName.trim(), arguments: args } : null;
};

const fitsSchema = (tool: ChatTool, keys: string[]): boolean => {
  const { properties, required = [] } = tool.schema.parameters;
  return (
    keys.every((key) => key in properties) &&
    required.every((key) => keys.includes(key))
  );
};

const callFromBareArguments = (
  body: string,
  toolSet: ChatToolSet,
  mentioned: Set<string>
): LLMToolCall | null => {
  const object = parseObject(body);
  const keys = object ? Object.keys(object) : [];
  if (!object || keys.length === 0) return null;
  const fitting = toolSet.tools.filter(
    (tool) => mentioned.has(tool.schema.name) && fitsSchema(tool, keys)
  );
  return fitting.length === 1
    ? { name: fitting[0].schema.name, arguments: object }
    : null;
};

const unquoted = (value: string): string =>
  value.trim().replace(WRAPPING_QUOTES, '$2').trim();

const callInKeyedSyntax = (
  text: string,
  toolSet: ChatToolSet
): LLMToolCall | null => {
  const match = KEYED_CALL.exec(text.replace(STRING_DELIMITER, ''));
  const tool = match
    ? toolSet.tools.find((candidate) => candidate.schema.name === match[1])
    : undefined;
  if (!match || !tool) return null;
  const keys = Object.keys(tool.schema.parameters.properties);
  if (keys.length === 0) return { name: match[1], arguments: {} };
  const nextKey = new RegExp(
    `,(?=\\s*(?:${keys.map((key) => key.replace(ESCAPE, '\\$&')).join('|')})\\s*:)`
  );
  const args: JsonObject = {};
  for (const pair of match[2].split(nextKey)) {
    const colon = pair.indexOf(':');
    const key = pair.slice(0, colon).trim();
    if (colon === -1 || !keys.includes(key)) return null;
    args[key] = unquoted(pair.slice(colon + 1));
  }
  return fitsSchema(tool, Object.keys(args))
    ? { name: match[1], arguments: args }
    : null;
};

const callsInKeyedSyntax = (
  text: string,
  toolSet: ChatToolSet
): LLMToolCall[] | null => {
  const parts = text.split(NEXT_KEYED_CALL);
  const calls = parts
    .map((part) => callInKeyedSyntax(part.trim(), toolSet))
    .filter((call): call is LLMToolCall => call !== null);
  return calls.length === parts.length
    ? calls.slice(0, MAX_TOOL_CALLS_PER_ROUND)
    : null;
};

const argumentsUpToClosingParen = (text: string): string | null => {
  let depth = 1;
  let quote = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      if (char === '\\') index += 1;
      else if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth += 1;
    else if (char === ')' && --depth === 0) return text.slice(0, index);
  }
  return null;
};

const callInPythonSyntax = (
  text: string,
  toolSet: ChatToolSet
): LLMToolCall | null => {
  const start = PYTHONIC_CALL_START.exec(text);
  const tool = start
    ? toolSet.tools.find((candidate) => candidate.schema.name === start[1])
    : undefined;
  const body = start
    ? argumentsUpToClosingParen(text.slice(start[0].length))
    : null;
  if (!start || !tool || body === null) return null;
  const args: JsonObject = {};
  for (const argument of body.matchAll(KEYWORD_ARGUMENT)) {
    args[argument[1]] = unquoted(argument[2]);
  }
  const positional = body.replace(KEYWORD_ARGUMENT, '').replace(/[\s,]/g, '');
  return positional === '' && fitsSchema(tool, Object.keys(args))
    ? { name: start[1], arguments: args }
    : null;
};

export const recoverNarratedCall = (
  response: string,
  toolSet: ChatToolSet
): { calls: LLMToolCall[]; text: string } | null => {
  const names = new Set(toolSet.tools.map((tool) => tool.schema.name));
  const mentioned = mentionedToolNames(response, toolSet);
  for (const block of response.matchAll(FENCED_BLOCK)) {
    const call =
      callNamedInBlock(block[1].toLowerCase(), block[2], names) ??
      callFromBareArguments(block[2], toolSet, mentioned);
    if (call) {
      return { calls: [call], text: response.slice(0, block.index).trim() };
    }
  }
  const whole = response
    .replace(THINKING_BLOCK, '')
    .replace(CALL_MARKER, '')
    .trim();
  if (whole.startsWith('call:')) {
    const calls = callsInKeyedSyntax(whole, toolSet);
    return calls ? { calls, text: '' } : null;
  }
  const call = whole.startsWith('{')
    ? callNamedInBlock('', whole, names)
    : callInPythonSyntax(whole, toolSet);
  return call ? { calls: [call], text: '' } : null;
};
