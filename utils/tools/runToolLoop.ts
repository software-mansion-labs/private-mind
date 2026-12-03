import {
  TOOL_ARGUMENT_PREVIEW_MAX_CHARS,
  TOOL_RESULT_MAX_CHARS,
} from '../../constants/tool-calling';
import type { ToolUseStat } from '../../database/chatRepository';
import type { LLMMessage, LLMToolCall } from '../../types/llmMessage';
import type { ToolConfirmationRequest } from '../../store/toolConfirmationStore';
import type { ChatTool, ChatToolSet } from './chatTools';
import { CANCELLED_PREFIX } from './actionTools';
import { parseToolCalls, withoutToolCallMarkup } from './toolCallFormat';

export type ToolUse = ToolUseStat;

export type ToolLoopOutcome =
  'no-call' | 'answered' | 'malformed' | 'round-cap' | 'stopped' | 'declined';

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
  confirmAction?: (request: ToolConfirmationRequest) => Promise<boolean>;
  answerDeclined?: () => R | undefined;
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

const previewOf = (tool: ChatTool, call: LLMToolCall): string | undefined => {
  const own = tool.preview?.(call.arguments)?.trim();
  return own
    ? clipped(own, TOOL_ARGUMENT_PREVIEW_MAX_CHARS)
    : argumentPreviewOf(call);
};

const findTool = (toolSet: ChatToolSet, name: string): ChatTool | undefined =>
  toolSet.tools.find((tool) => tool.schema.name === name);

const callsOnlyKnownTools = (toolSet: ChatToolSet, calls: LLMToolCall[]) =>
  calls.every((call) => findTool(toolSet, call.name) !== undefined);

const withoutLeftoverCall = <R extends ToolRoundResult>(result: R): R =>
  result.response === null
    ? result
    : { ...result, response: withoutToolCallMarkup(result.response) };

type ToolRun = { content: string; status: ToolUse['status'] };

const FAILURE_PREFIXES = ['Error:', 'Failed:'];

const statusOf = (content: string): ToolUse['status'] => {
  if (content.startsWith(CANCELLED_PREFIX)) return 'cancelled';
  return FAILURE_PREFIXES.some((prefix) => content.startsWith(prefix))
    ? 'error'
    : 'ok';
};

const executeTool = async (
  tool: ChatTool,
  call: LLMToolCall,
  signal?: AbortSignal
): Promise<ToolRun> => {
  try {
    const content = await tool.execute(call.arguments, signal);
    return {
      content: clipped(content, tool.maxResultChars ?? TOOL_RESULT_MAX_CHARS),
      status: statusOf(content),
    };
  } catch (error) {
    return {
      content: `Error: ${call.name} failed: ${String((error as Error)?.message ?? error)}`,
      status: 'error',
    };
  }
};

const runTool = async (
  tool: ChatTool,
  call: LLMToolCall,
  confirmAction: RunToolLoopOptions<ToolRoundResult>['confirmAction'],
  signal?: AbortSignal
): Promise<ToolRun> => {
  if (!tool.confirmation) return executeTool(tool, call, signal);
  const request = await tool.confirmation(call.arguments);
  if ('error' in request) return { content: request.error, status: 'error' };
  const confirmed = confirmAction ? await confirmAction(request) : false;
  if (!confirmed) {
    return {
      content: `${CANCELLED_PREFIX} the user tapped Cancel. ${call.name} did not run and nothing was done. Tell the user it was not done, and do not try it again.`,
      status: 'cancelled',
    };
  }
  return executeTool(tool, call, signal);
};

export const runToolLoop = async <R extends ToolRoundResult>({
  messages,
  toolSet,
  maxRounds,
  generate,
  isStopped,
  onToolUses,
  confirmAction,
  answerDeclined,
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
        argument: previewOf(tool, call),
        status: 'running',
        ms: 0,
      };
      uses.push(use);
      publish();
      const { content, status } = await runTool(
        tool,
        call,
        confirmAction,
        signal
      );
      use.status = status;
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
    if (uses.some((use) => use.status === 'cancelled')) {
      const answer =
        answerDeclined?.() ??
        (await generate([...messages, ...exchange], false));
      return {
        result: withoutLeftoverCall(answer),
        exchange,
        uses,
        outcome: 'declined',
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
