import {
  TOOL_ARGUMENT_PREVIEW_MAX_CHARS,
  TOOL_RESULT_MAX_CHARS,
} from '../../constants/tool-calling';
import type { ToolUseStat } from '../../database/chatRepository';
import type { LLMMessage, LLMToolCall } from '../../types/llmMessage';
import type { ToolConfirmationRequest } from '../../store/toolConfirmationStore';
import type { ChatTool, ChatToolSet } from './chatTools';
import { CANCELLED_PREFIX } from './actionTools';
import {
  parseToolCalls,
  withoutToolCallMarkup,
  type ParsedToolCalls,
} from './toolCallFormat';

export type ToolUse = ToolUseStat;

export type ToolLoopOutcome =
  | 'no-call'
  | 'answered'
  | 'malformed'
  | 'round-cap'
  | 'time-cap'
  | 'stopped'
  | 'declined';

export interface ToolRoundResult {
  response: string | null;
  writtenText?: string | null;
}

export interface RunToolLoopOptions<R extends ToolRoundResult> {
  messages: LLMMessage[];
  toolSet: ChatToolSet;
  maxRounds: number;
  generate: (messages: LLMMessage[], withTools: boolean) => Promise<R>;
  isStopped: () => boolean;
  onToolUses?: (uses: ToolUse[]) => void;
  confirmAction?: (request: ToolConfirmationRequest) => Promise<boolean>;
  signal?: AbortSignal;
  now?: () => number;
  remindStepsLeft?: boolean;
  answerLanguageNote?: string;
  fitsPrompt?: (messages: LLMMessage[]) => boolean;
  checkIn?: CheckIn;
  beforeAnswer?: (uses: ToolUse[]) => string | null;
  callInstead?: (uses: ToolUse[]) => LLMToolCall | null;
}

export interface CheckIn {
  everyMs: number;
  keepGoing: (progress: {
    elapsedMs: number;
    uses: ToolUse[];
  }) => Promise<boolean>;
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

type ToolRun = {
  content: string;
  status: ToolUse['status'];
  signInUrl?: string;
};

export const SIGN_IN_NEEDED_PREFIX = 'Sign-in needed:';
const SIGN_IN_NEEDED_LINE = /^Sign-in needed: (https?:\/\/\S+)/;

const FAILURE_PREFIXES = ['Error:', 'Failed:'];

const QUOTED_QUESTION_MAX_CHARS = 300;
const MAX_SEND_BACKS = 2;
const FINAL_ANSWER_RULES =
  'Start with the answer itself: the names, numbers, prices, dates or hours the results give. Do not describe the pages or the steps you took. If the results do not answer it, say so in one sentence and give the closest facts they do contain.';

const latestQuestion = (messages: LLMMessage[]): string =>
  (
    [...messages].reverse().find((message) => message.role === 'user')
      ?.content ?? ''
  )
    .trim()
    .slice(0, QUOTED_QUESTION_MAX_CHARS);

export const finalAnswerNudge = (messages: LLMMessage[]): LLMMessage => {
  const question = latestQuestion(messages);
  return {
    role: 'user',
    content: question
      ? `Stop using tools now and answer this question directly: "${question}". ${FINAL_ANSWER_RULES}`
      : `Stop using tools now and answer my question directly. ${FINAL_ANSWER_RULES}`,
  };
};

const REPEATED_CALL_RESULT =
  'Error: you already made this exact call and its result is above. Use that result, try something different, or answer now.';

const RESTARTED_ANSWER = /[a-z][.!?](?=[A-Z][a-z]|I )/;
const RESTART_MIN_CHARS = 40;

export const withoutRestartedAnswer = (text: string): string => {
  const restart = RESTARTED_ANSWER.exec(text.slice(RESTART_MIN_CHARS));
  return restart ? text.slice(0, RESTART_MIN_CHARS + restart.index + 2) : text;
};

const firstAnswerOf = <R extends ToolRoundResult>(result: R): R => {
  const cleaned = withoutLeftoverCall(result);
  return cleaned.response === null
    ? cleaned
    : { ...cleaned, response: withoutRestartedAnswer(cleaned.response) };
};

const DROPPED_RESULT = '(older tool result dropped to make room)';
const KEPT_RECENT_RESULTS = 1;

const supersededBySameTool = (
  exchange: LLMMessage[],
  resultIndex: number
): boolean => {
  const toolName = exchange[resultIndex]?.toolName;
  const nextCall = exchange
    .slice(resultIndex + 1)
    .find((message) => message.role === 'assistant' && message.toolCalls);
  return (
    !!toolName && !!nextCall?.toolCalls?.some((call) => call.name === toolName)
  );
};

const shrinkToFit = (
  messages: LLMMessage[],
  exchange: LLMMessage[],
  fitsPrompt: (messages: LLMMessage[]) => boolean
): LLMMessage[] => {
  const shrunk = [...exchange];
  const toolIndexes = shrunk
    .map((message, index) => (message.role === 'tool' ? index : -1))
    .filter((index) => index >= 0)
    .slice(0, -KEPT_RECENT_RESULTS);
  const superseded = toolIndexes.filter((index) =>
    supersededBySameTool(exchange, index)
  );
  const dropOrder = [
    ...superseded,
    ...toolIndexes.filter((index) => !superseded.includes(index)),
  ];
  for (const index of dropOrder) {
    if (fitsPrompt([...messages, ...shrunk, finalAnswerNudge(messages)])) {
      break;
    }
    shrunk[index] = { ...shrunk[index]!, content: DROPPED_RESULT };
  }
  return shrunk;
};

const callKey = (call: LLMToolCall): string =>
  `${call.name}:${JSON.stringify(call.arguments)}`;

const stepsLeftNote = (left: number): string =>
  left > 0
    ? `\n\n(${left} tool ${left === 1 ? 'step' : 'steps'} left. If the results above answer the question, answer now.)`
    : '\n\n(No tool steps left. Answer now with what you found.)';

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
    const signInUrl = SIGN_IN_NEEDED_LINE.exec(content)?.[1];
    return {
      content: clipped(content, tool.maxResultChars ?? TOOL_RESULT_MAX_CHARS),
      status: signInUrl ? 'sign-in' : statusOf(content),
      ...(signInUrl ? { signInUrl } : {}),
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
  const request = tool.confirmation(call.arguments);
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
  signal,
  now = Date.now,
  remindStepsLeft = false,
  answerLanguageNote = '',
  fitsPrompt = () => true,
  checkIn,
  beforeAnswer,
  callInstead,
}: RunToolLoopOptions<R>): Promise<ToolLoopResult<R>> => {
  const sentBack = new Set<string>();
  let calledInstead = false;
  const loopStartedAt = now();
  let nextCheckAt = checkIn ? loopStartedAt + checkIn.everyMs : Infinity;
  let outcome: ToolLoopOutcome = 'round-cap';
  const exchange: LLMMessage[] = [];
  const dropped = new Set<number>();
  const prompted = (): LLMMessage[] =>
    exchange.map((message, index) =>
      dropped.has(index) ? { ...message, content: DROPPED_RESULT } : message
    );
  const madeCalls = new Set<string>();
  const uses: ToolUse[] = [];
  const publish = () => onToolUses?.(uses.map((use) => ({ ...use })));

  for (let round = 0; round < maxRounds; round += 1) {
    if (round > 0 && !fitsPrompt([...messages, ...prompted()])) {
      const shrunk = shrinkToFit(messages, prompted(), fitsPrompt);
      if (!fitsPrompt([...messages, ...shrunk])) break;
      shrunk.forEach((message, index) => {
        if (message.content === DROPPED_RESULT) dropped.add(index);
      });
    }
    if (checkIn && round > 0 && now() >= nextCheckAt) {
      const keepGoing = await checkIn.keepGoing({
        elapsedMs: now() - loopStartedAt,
        uses: uses.map((use) => ({ ...use })),
      });
      if (isStopped()) {
        return {
          result: { response: '' } as R,
          exchange,
          uses,
          outcome: 'stopped',
        };
      }
      if (!keepGoing) {
        outcome = 'time-cap';
        break;
      }
      nextCheckAt = now() + checkIn.everyMs;
    }
    const result = await generate([...messages, ...prompted()], true);
    if (isStopped()) {
      return {
        result: withoutLeftoverCall(result),
        exchange,
        uses,
        outcome: 'stopped',
      };
    }
    const written = parseToolCalls(result.writtenText ?? result.response ?? '');
    const sendBack =
      written.kind === 'none' &&
      sentBack.size < MAX_SEND_BACKS &&
      round < maxRounds - 1
        ? beforeAnswer?.(uses)
        : null;
    if (sendBack && !sentBack.has(sendBack)) {
      sentBack.add(sendBack);
      exchange.push({ role: 'user', content: sendBack });
      continue;
    }
    const instead =
      written.kind === 'none' && !calledInstead && round < maxRounds - 1
        ? (callInstead?.(uses) ?? null)
        : null;
    if (instead) calledInstead = true;
    const parsed: ParsedToolCalls = instead
      ? { kind: 'calls', calls: [instead], text: '' }
      : written;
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
      const fallback = await generate([...messages, ...prompted()], false);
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
      const repeated = !tool.repeatable && madeCalls.has(callKey(call));
      madeCalls.add(callKey(call));
      const { content, status, signInUrl } = repeated
        ? { content: REPEATED_CALL_RESULT, status: 'error' as const }
        : await runTool(tool, call, confirmAction, signal);
      use.status = status;
      if (signInUrl) use.signInUrl = signInUrl;
      use.ms = now() - startedAt;
      publish();
      exchange.push({
        role: 'tool',
        content: remindStepsLeft
          ? `${content}${stepsLeftNote(maxRounds - round - 1)}${answerLanguageNote}`
          : content,
        toolName: call.name,
      });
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
      const answer = await generate([...messages, ...prompted()], false);
      return {
        result: firstAnswerOf(answer),
        exchange,
        uses,
        outcome: 'declined',
      };
    }
  }

  const final = await generate(
    [
      ...messages,
      ...shrinkToFit(messages, prompted(), fitsPrompt),
      {
        ...finalAnswerNudge(messages),
        content: `${finalAnswerNudge(messages).content}${answerLanguageNote}`,
      },
    ],
    false
  );
  return {
    result: withoutLeftoverCall(final),
    exchange,
    uses,
    outcome,
  };
};
