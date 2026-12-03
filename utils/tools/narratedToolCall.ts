import type { LLMToolCall } from '../../types/llmMessage';
import type { ChatTool, ChatToolSet } from './chatTools';

const FENCED_BLOCK = /```([\w-]*)[ \t]*\n([\s\S]*?)```/g;
const ESCAPE = /[.*+?^${}()|[\]\\]/g;
const THINKING_BLOCK = /<think>[\s\S]*?<\/think>/g;
const PYTHON_TAG = '<|python_tag|>';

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
  const rawName = object?.name ?? object?.tool;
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
    .replace(PYTHON_TAG, '')
    .trim();
  const call = whole.startsWith('{')
    ? callNamedInBlock('', whole, names)
    : null;
  return call ? { calls: [call], text: '' } : null;
};
