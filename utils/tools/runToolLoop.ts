import {
  INFO_TOOL_TIMEOUT_MS,
  TOOL_ARGUMENT_PREVIEW_MAX_CHARS,
  TOOL_RESULT_MAX_CHARS,
  TURN_INSTRUCTIONS_OPEN,
} from '../../constants/tool-calling';
import type { ToolUseStat } from '../../database/chatRepository';
import type { LLMMessage, LLMToolCall } from '../../types/llmMessage';
import type { ToolConfirmationRequest } from '../../store/toolConfirmationStore';
import type { ChatTool, ChatToolSet, Handoff } from './chatTools';
import { CANCELLED_PREFIX } from './actionTools';
import { parseToolCalls, withoutToolCallMarkup } from './toolCallFormat';
import {
  mentionedToolNames,
  recoverNarratedCall,
  withoutClosedThinking,
} from './narratedToolCall';
import { toolResultForPeople } from './toolResultForPeople';
import { claimsAnActionRan } from './claimedAction';
import { stripSpecialTokens } from '../specialTokens';
import { cutThinkingOffAnswer } from '../thinking';

const REASONING_MAX_CHARS = 2000;
const THINK_OPEN = '<think>';
const THINK_CLOSE = '</think>';

const clippedReasoning = (text: string): string | undefined => {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  return trimmed.length <= REASONING_MAX_CHARS
    ? trimmed
    : `${trimmed.slice(0, REASONING_MAX_CHARS).trimEnd()}…`;
};

const strayReasoningOf = (written: string): string | undefined => {
  const close = written.indexOf(THINK_CLOSE);
  if (close <= 0) return undefined;
  return clippedReasoning(
    stripSpecialTokens(written.slice(0, close)).split(THINK_OPEN).join('')
  );
};

export interface SeparatedToolAnswer<R extends ToolRoundResult> {
  result: R;
  reasoning?: string;
}

export const separateStrayReasoning = <R extends ToolRoundResult>(
  result: R
): SeparatedToolAnswer<R> => {
  const written = result.writtenText ?? '';
  const reasoning = strayReasoningOf(written);
  if (!reasoning) return { result };
  if (cutThinkingOffAnswer(written).answerEnded) return { result };
  const afterClose = written.slice(
    written.indexOf(THINK_CLOSE) + THINK_CLOSE.length
  );
  const answer = withoutToolCallMarkup(
    cutThinkingOffAnswer(afterClose).text
  ).trim();
  if (!answer) return { result };
  return { result: { ...result, response: answer }, reasoning };
};

const roundReasoningOf = (
  written: string,
  textBeforeCall: string
): string | undefined =>
  strayReasoningOf(written) ??
  clippedReasoning(
    stripSpecialTokens(textBeforeCall)
      .split(THINK_OPEN)
      .join('')
      .split(THINK_CLOSE)
      .join('')
  );

export type ToolUse = ToolUseStat;

export type ToolLoopOutcome =
  | 'no-call'
  | 'answered'
  | 'malformed'
  | 'round-cap'
  | 'stopped'
  | 'declined'
  | 'handed-off'
  | 'repeated';

export interface ToolRoundResult {
  response: string | null;
  writtenText?: string | null;
  reachedTokenLimit?: boolean;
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
  answerHandedOff?: (handoffs: Handoff[]) => R | undefined;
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

const allowedThisTurn = (toolSet: ChatToolSet, name: string) =>
  !toolSet.allowed || toolSet.allowed.includes(name);

const notForThisMessage = (name: string): ToolRun => ({
  content: `Error: ${name} is not available for this message. Answer without it.`,
  status: 'error',
});

const callsOnlyKnownTools = (toolSet: ChatToolSet, calls: LLMToolCall[]) =>
  calls.every((call) => findTool(toolSet, call.name) !== undefined);

const withoutLeftoverCall = <R extends ToolRoundResult>(result: R): R =>
  result.response === null
    ? result
    : { ...result, response: withoutToolCallMarkup(result.response) };

type ToolRun = {
  content: string;
  status: ToolUse['status'];
  access?: ToolUse['access'];
  handoff?: Handoff;
};

const FAILURE_PREFIXES = ['Error:', 'Failed:'];

export const CALL_NOW_NUDGE =
  'You described a tool call instead of making it. Make the tool call now, or answer without it.';

export const CLAIMED_DONE_NUDGE =
  'You said it was done, but no tool ran and nothing was done. Make the tool call now, or tell the user it was not done.';

const offersAnAction = (toolSet: ChatToolSet) =>
  toolSet.tools.some(
    (tool) =>
      tool.kind === 'action' && allowedThisTurn(toolSet, tool.schema.name)
  );

const callSignature = (call: LLMToolCall): string =>
  `${call.name}:${JSON.stringify(
    Object.keys(call.arguments)
      .sort()
      .map((key) => [key, call.arguments[key]])
  )}`;

const parsedOrRecovered = (response: string, toolSet: ChatToolSet) => {
  const parsed = parseToolCalls(response);
  if (parsed.kind === 'calls') return parsed;
  const recovered = recoverNarratedCall(response, toolSet);
  return recovered ? { kind: 'calls' as const, ...recovered } : parsed;
};

const statusOf = (content: string): ToolUse['status'] => {
  if (content.startsWith(CANCELLED_PREFIX)) return 'cancelled';
  return FAILURE_PREFIXES.some((prefix) => content.startsWith(prefix))
    ? 'error'
    : 'ok';
};

const failedRun = (call: LLMToolCall, error: unknown): ToolRun => ({
  content: `Error: ${call.name} failed: ${String((error as Error)?.message ?? error)}`,
  status: 'error',
});

const TIMED_OUT = Symbol('timed out');

const mayRunOutOfTime = (tool: ChatTool) =>
  tool.kind === 'info' && !tool.keepsItsOwnDeadline;

const executeWithinDeadline = async (
  tool: ChatTool,
  call: LLMToolCall,
  signal?: AbortSignal
): Promise<Awaited<ReturnType<ChatTool['execute']>> | typeof TIMED_OUT> => {
  if (!mayRunOutOfTime(tool)) return tool.execute(call.arguments, signal);
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal?.addEventListener('abort', stop, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => {
      resolve(TIMED_OUT);
      controller.abort();
    }, INFO_TOOL_TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      tool.execute(call.arguments, controller.signal),
      deadline,
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
};

const timedOutRun = (call: LLMToolCall): ToolRun => ({
  content: `Error: ${call.name} took too long and was stopped. Tell the user it did not finish.`,
  status: 'error',
});

const executeTool = async (
  tool: ChatTool,
  call: LLMToolCall,
  signal?: AbortSignal
): Promise<ToolRun> => {
  try {
    const output = await executeWithinDeadline(tool, call, signal);
    if (output === TIMED_OUT) return timedOutRun(call);
    const { content, access, handoff } =
      typeof output === 'string' ? { content: output } : output;
    return {
      content: clipped(content, tool.maxResultChars ?? TOOL_RESULT_MAX_CHARS),
      status: statusOf(content),
      access,
      handoff,
    };
  } catch (error) {
    return failedRun(call, error);
  }
};

const USER_WORDS_TURNS = 3;

const wordsTheUserWrote = (content: string): string => {
  const start = content.lastIndexOf(`\n\n${TURN_INSTRUCTIONS_OPEN}`);
  return start < 0 ? content : content.slice(0, start);
};

const recentUserWords = (messages: LLMMessage[]): string =>
  messages
    .filter((message) => message.role === 'user')
    .slice(-USER_WORDS_TURNS)
    .map((message) =>
      typeof message.content === 'string'
        ? wordsTheUserWrote(message.content)
        : ''
    )
    .join('\n');

const lastAnswerShown = (messages: LLMMessage[]): string => {
  const answer = messages.findLast((message) => message.role === 'assistant');
  return typeof answer?.content === 'string' ? answer.content : '';
};

const runTool = async (
  tool: ChatTool,
  call: LLMToolCall,
  confirmAction: RunToolLoopOptions<ToolRoundResult>['confirmAction'],
  userWords: string,
  shownToUser: string,
  privateDataRead: boolean,
  signal?: AbortSignal
): Promise<ToolRun> => {
  let request: Awaited<ReturnType<NonNullable<ChatTool['confirmation']>>>;
  try {
    const unsaid = tool.saysWhatUserNeverSaid?.(
      call.arguments,
      userWords,
      shownToUser
    );
    if (unsaid) return { content: unsaid, status: 'error' };
    const confirmation =
      tool.confirmation ??
      (privateDataRead ? tool.confirmationAfterPrivateReads : undefined);
    if (!confirmation) return executeTool(tool, call, signal);
    request = await confirmation(call.arguments);
  } catch (error) {
    return failedRun(call, error);
  }
  if ('error' in request) {
    return { content: request.error, status: 'error', access: request.access };
  }
  const confirmed = confirmAction
    ? await confirmAction({ ...request, toolName: call.name })
    : false;
  if (!confirmed) {
    return {
      content:
        tool.resultWhenCancelled ??
        `${CANCELLED_PREFIX} the user tapped Cancel. ${call.name} did not run and nothing was done. Tell the user it was not done, and do not try it again.`,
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
  answerHandedOff,
  signal,
  now = Date.now,
}: RunToolLoopOptions<R>): Promise<ToolLoopResult<R>> => {
  const exchange: LLMMessage[] = [];
  const uses: ToolUse[] = [];
  const publish = () => onToolUses?.(uses.map((use) => ({ ...use })));
  const madeCalls = new Set<string>();
  let nudgedAt = -1;
  let nudgedForAClaim = false;
  let privateDataRead = false;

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
    const response = result.response ?? '';
    const written = result.writtenText ?? response;
    const parsed = parsedOrRecovered(written, toolSet);
    if (parsed.kind === 'none') {
      const shown = withoutClosedThinking(written);
      const claimed =
        uses.length === 0 &&
        offersAnAction(toolSet) &&
        claimsAnActionRan(shown);
      if (
        nudgedAt < 0 &&
        uses.length === 0 &&
        !result.reachedTokenLimit &&
        (claimed || mentionedToolNames(shown, toolSet).size > 0)
      ) {
        nudgedAt = exchange.length;
        nudgedForAClaim = claimed;
        exchange.push(
          { role: 'assistant', content: response },
          {
            role: 'user',
            content: claimed ? CLAIMED_DONE_NUDGE : CALL_NOW_NUDGE,
          }
        );
        continue;
      }
      if (nudgedForAClaim && uses.length === 0) {
        exchange.splice(nudgedAt, 2);
        return {
          result: claimed ? (answerDeclined?.() ?? result) : result,
          exchange,
          uses,
          outcome: 'no-call',
        };
      }
      if (nudgedAt >= 0 && uses.length === 0) {
        exchange.splice(nudgedAt, 2);
        const answer = await generate([...messages, ...exchange], false);
        return { result: answer, exchange, uses, outcome: 'no-call' };
      }
      return {
        result,
        exchange,
        uses,
        outcome: uses.length === 0 ? 'no-call' : 'answered',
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

    if (parsed.calls.every((call) => madeCalls.has(callSignature(call)))) {
      const answer = await generate([...messages, ...exchange], false);
      return {
        result: withoutLeftoverCall(answer),
        exchange,
        uses,
        outcome: 'repeated',
      };
    }
    for (const call of parsed.calls) madeCalls.add(callSignature(call));

    exchange.push({
      role: 'assistant',
      content: parsed.text,
      toolCalls: parsed.calls,
    });
    const roundReasoning = roundReasoningOf(written, parsed.text);
    const roundHandoffs: (Handoff | undefined)[] = [];
    for (const [index, call] of parsed.calls.entries()) {
      const tool = findTool(toolSet, call.name) as ChatTool;
      const startedAt = now();
      const use: ToolUse = {
        name: call.name,
        label: tool.labelFor?.(call.arguments) ?? tool.label,
        argument: previewOf(tool, call),
        status: 'running',
        ms: 0,
        ...(index === 0 && roundReasoning && { reasoning: roundReasoning }),
      };
      uses.push(use);
      publish();
      const { content, status, access, handoff } = allowedThisTurn(
        toolSet,
        call.name
      )
        ? await runTool(
            tool,
            call,
            confirmAction,
            recentUserWords(messages),
            lastAnswerShown(messages),
            privateDataRead,
            signal
          )
        : notForThisMessage(call.name);
      if (status === 'ok' && tool.readsPrivateData) privateDataRead = true;
      use.status = status;
      use.ms = now() - startedAt;
      use.detail = toolResultForPeople(content, status);
      if (access) use.access = access;
      publish();
      exchange.push({ role: 'tool', content, toolName: call.name });
      roundHandoffs.push(status === 'ok' ? handoff : undefined);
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
      const wantsAnAnswer = uses.every(
        (use) =>
          use.status !== 'cancelled' ||
          !!findTool(toolSet, use.name)?.resultWhenCancelled
      );
      const answer =
        (wantsAnAnswer ? undefined : answerDeclined?.()) ??
        (await generate([...messages, ...exchange], false));
      return {
        result: withoutLeftoverCall(answer),
        exchange,
        uses,
        outcome: 'declined',
      };
    }
    const handoffs = roundHandoffs.filter(
      (handoff): handoff is Handoff => handoff !== undefined
    );
    const handedOffOnly = handoffs.length === roundHandoffs.length;
    const handedOffAnswer = handedOffOnly
      ? answerHandedOff?.(handoffs)
      : undefined;
    if (handedOffAnswer) {
      return {
        result: handedOffAnswer,
        exchange,
        uses,
        outcome: 'handed-off',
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

export const passagesFromToolResults = (
  exchange: LLMMessage[],
  toolSet: ChatToolSet
): string =>
  exchange
    .filter(
      (message) =>
        message.role === 'tool' &&
        toolSet.tools.some(
          (tool) =>
            tool.returnsPassages && tool.schema.name === message.toolName
        )
    )
    .map((message) => message.content)
    .join('\n\n');
