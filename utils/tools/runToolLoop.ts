import {
  TOOL_ARGUMENT_PREVIEW_MAX_CHARS,
  TOOL_RESULT_MAX_CHARS,
} from '../../constants/tool-calling';
import type { ToolUseStat } from '../../database/chatRepository';
import type { LLMMessage, LLMToolCall } from '../../types/llmMessage';
import type { ChatTool, ChatToolSet } from './chatTools';
import { parseToolCalls, withoutToolCallMarkup } from './toolCallFormat';

export type ToolUse = ToolUseStat;

export type ToolLoopOutcome =
  'no-call' | 'answered' | 'malformed' | 'round-cap' | 'stopped';

export interface ToolRoundResult {
  response: string | null;
}

export interface RunToolLoopOptions<R extends ToolRoundResult> {
  messages: LLMMessage[];
  toolSet: ChatToolSet;
  maxRounds: number;
  generate: (messages: LLMMessage[], withTools: boolean) => Promise<R>;
  isStopped: () => boolean;
  onToolUses?: (uses: ToolUse[]) => void;
  signal?: AbortSignal;
  now?: () => number;
}

export interface ToolLoopResult<R extends ToolRoundResult> {
  result: R;
  exchange: LLMMessage[];
  uses: ToolUse[];
  outcome: ToolLoopOutcome;
  malformedCall?: string;
}

const clipped = (text: string, limit: number): string =>
  text.length > limit ? `${text.slice(0, limit - 1)}…` : text;

const argumentPreviewOf = (call: LLMToolCall): string | undefined => {
  const values = Object.values(call.arguments)
    .map((value) => (typeof value === 'string' ? value : JSON.stringify(value)))
    .filter((value) => value && value.trim());
  if (values.length === 0) return undefined;
  return clipped(values.join(', ').trim(), TOOL_ARGUMENT_PREVIEW_MAX_CHARS);
};

const findTool = (toolSet: ChatToolSet, name: string): ChatTool | undefined =>
  toolSet.tools.find((tool) => tool.schema.name === name);

const callsOnlyKnownTools = (toolSet: ChatToolSet, calls: LLMToolCall[]) =>
  calls.every((call) => findTool(toolSet, call.name) !== undefined);

const withoutLeftoverCall = <R extends ToolRoundResult>(result: R): R =>
  result.response === null
    ? result
    : { ...result, response: withoutToolCallMarkup(result.response) };

const runTool = async (
  tool: ChatTool,
  call: LLMToolCall,
  signal?: AbortSignal
): Promise<{ content: string; ok: boolean }> => {
  try {
    const content = await tool.execute(call.arguments, signal);
    return {
      content: clipped(content, tool.maxResultChars ?? TOOL_RESULT_MAX_CHARS),
      ok: !content.startsWith('Error:'),
    };
  } catch (error) {
    return {
      content: `Error: ${call.name} failed: ${String((error as Error)?.message ?? error)}`,
      ok: false,
    };
  }
};

export const runToolLoop = async <R extends ToolRoundResult>({
  messages,
  toolSet,
  maxRounds,
  generate,
  isStopped,
  onToolUses,
  signal,
  now = Date.now,
}: RunToolLoopOptions<R>): Promise<ToolLoopResult<R>> => {
  const exchange: LLMMessage[] = [];
  const uses: ToolUse[] = [];
  const publish = () => onToolUses?.(uses.map((use) => ({ ...use })));

  for (let round = 0; round < maxRounds; round += 1) {
    const result = await generate([...messages, ...exchange], true);
    if (isStopped()) {
      return {
        result: withoutLeftoverCall(result),
        exchange,
        uses,
        outcome: 'stopped',
      };
    }
    const parsed = parseToolCalls(result.response ?? '');
    if (parsed.kind === 'none') {
      return {
        result,
        exchange,
        uses,
        outcome: round === 0 ? 'no-call' : 'answered',
      };
    }
    if (
      parsed.kind === 'malformed' ||
      !callsOnlyKnownTools(toolSet, parsed.calls)
    ) {
      const fallback = await generate([...messages, ...exchange], false);
      return {
        result: withoutLeftoverCall(fallback),
        exchange,
        uses,
        outcome: 'malformed',
        malformedCall: result.response ?? '',
      };
    }

    exchange.push({
      role: 'assistant',
      content: parsed.text,
      toolCalls: parsed.calls,
    });
    for (const call of parsed.calls) {
      const tool = findTool(toolSet, call.name) as ChatTool;
      const startedAt = now();
      const use: ToolUse = {
        name: call.name,
        label: tool.label,
        argument: argumentPreviewOf(call),
        status: 'running',
        ms: 0,
      };
      uses.push(use);
      publish();
      const { content, ok } = await runTool(tool, call, signal);
      use.status = ok ? 'ok' : 'error';
      use.ms = now() - startedAt;
      publish();
      exchange.push({ role: 'tool', content, toolName: call.name });
    }
    if (isStopped()) {
      return {
        result: { ...result, response: '' },
        exchange,
        uses,
        outcome: 'stopped',
      };
    }
  }

  const final = await generate([...messages, ...exchange], false);
  return {
    result: withoutLeftoverCall(final),
    exchange,
    uses,
    outcome: 'round-cap',
  };
};
