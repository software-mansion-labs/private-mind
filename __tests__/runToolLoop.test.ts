import {
  finalAnswerNudge,
  runToolLoop,
  withoutRestartedAnswer,
  type ToolRoundResult,
} from '../utils/tools/runToolLoop';
import { createChatTools, type ChatToolSet } from '../utils/tools/chatTools';
import type { LLMMessage } from '../types/llmMessage';

const QUESTION: LLMMessage[] = [
  { role: 'system', content: 'Be helpful.' },
  { role: 'user', content: 'What is 17*23?' },
];

const CALCULATE_CALL =
  '<tool_call>\n<function=calculate>\n<parameter=expression>\n17*23\n</parameter>\n</function>\n</tool_call>';
const DATE_CALL =
  '<tool_call>\n<function=get_current_datetime>\n</function>\n</tool_call>';

const toolSet = (): ChatToolSet =>
  createChatTools({
    now: () => new Date(2026, 10, 26, 14, 5),
    readDeviceStatus: async () => ({
      batteryLevel: 0.81,
      charging: false,
      freeStorageBytes: 0,
      totalStorageBytes: null,
    }),
  });

const scripted = (replies: (string | null)[]) => {
  const calls: { messages: LLMMessage[]; withTools: boolean }[] = [];
  const generate = jest.fn(
    async (messages: LLMMessage[], withTools: boolean) => {
      calls.push({ messages, withTools });
      return { response: replies[calls.length - 1] ?? 'out of replies' };
    }
  );
  return { generate, calls };
};

const loop = (
  generate: ReturnType<typeof scripted>['generate'],
  overrides: Partial<Parameters<typeof runToolLoop>[0]> = {}
) =>
  runToolLoop({
    messages: QUESTION,
    toolSet: toolSet(),
    maxRounds: 3,
    generate,
    isStopped: () => false,
    now: () => 0,
    ...overrides,
  });

describe('runToolLoop', () => {
  it('marks a tool use that hit a sign-in page and keeps the page address for a Sign in button', async () => {
    const tools: ChatToolSet = {
      tools: [
        {
          label: 'Opened a page',
          kind: 'info',
          schema: {
            name: 'open_page',
            description: 'Open a page',
            parameters: {
              type: 'object',
              properties: { target: { type: 'string' } },
              required: ['target'],
            },
          },
          execute: async () =>
            'Sign-in needed: https://github.com/settings/profile\ngithub.com shows a sign-in page instead of the content.',
        },
      ],
      guidance: '',
    };
    const { generate } = scripted([
      '<tool_call>\n<function=open_page>\n<parameter=target>\nhttps://github.com/settings/profile\n</parameter>\n</function>\n</tool_call>',
      'Please sign in to github.com and ask again.',
    ]);
    const result = await loop(generate, { toolSet: tools });
    expect(result.uses[0]).toMatchObject({
      status: 'sign-in',
      signInUrl: 'https://github.com/settings/profile',
    });
  });

  it('returns the first answer as it is when the model calls no tool', async () => {
    const { generate, calls } = scripted(['Hello there.']);
    const result = await loop(generate);
    expect(result).toMatchObject({
      outcome: 'no-call',
      result: { response: 'Hello there.' },
      exchange: [],
      uses: [],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].withTools).toBe(true);
  });

  it('runs the called tool and gives its result back before the answer', async () => {
    const { generate, calls } = scripted([CALCULATE_CALL, '17 × 23 = 391.']);
    const result = await loop(generate);

    expect(result.outcome).toBe('answered');
    expect(result.result.response).toBe('17 × 23 = 391.');
    expect(calls[1].messages.slice(QUESTION.length)).toEqual([
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ name: 'calculate', arguments: { expression: '17*23' } }],
      },
      { role: 'tool', content: '17*23 = 391', toolName: 'calculate' },
    ]);
    expect(calls[1].withTools).toBe(true);
    expect(result.uses).toEqual([
      {
        name: 'calculate',
        label: 'Calculated',
        argument: '17*23',
        status: 'ok',
        ms: 0,
      },
    ]);
  });

  it('runs a call the display filter cut from the answer it shows', async () => {
    const replies: ToolRoundResult[] = [
      {
        response: 'It is 391.',
        writtenText: `${CALCULATE_CALL}</think>It is 391.`,
      },
      { response: '17 × 23 = 391.' },
    ];
    const result = await runToolLoop({
      messages: QUESTION,
      toolSet: toolSet(),
      maxRounds: 3,
      generate: async () => replies.shift() ?? { response: '' },
      isStopped: () => false,
      now: () => 0,
    });

    expect(result.outcome).toBe('answered');
    expect(result.uses.map((use) => use.name)).toEqual(['calculate']);
    expect(result.result.response).toBe('17 × 23 = 391.');
  });

  it('chains two tools across rounds', async () => {
    const { generate } = scripted([DATE_CALL, CALCULATE_CALL, 'Done.']);
    const result = await loop(generate);
    expect(result.uses.map((use) => use.name)).toEqual([
      'get_current_datetime',
      'calculate',
    ]);
    expect(result.exchange[1].content).toContain('Thursday, 26 November 2026');
  });

  it('reports each tool as running, then finished, while it works', async () => {
    const onToolUses = jest.fn();
    const { generate } = scripted([CALCULATE_CALL, 'Done.']);
    await loop(generate, { onToolUses });
    expect(onToolUses.mock.calls.map(([uses]) => uses[0].status)).toEqual([
      'running',
      'ok',
    ]);
  });

  it('answers without tools after the round cap, so a model that keeps calling still answers', async () => {
    const { generate, calls } = scripted([
      CALCULATE_CALL,
      CALCULATE_CALL,
      'Final answer.',
    ]);
    const result = await loop(generate, { maxRounds: 2 });
    expect(result.outcome).toBe('round-cap');
    expect(result.result.response).toBe('Final answer.');
    expect(calls.map((call) => call.withTools)).toEqual([true, true, false]);
    expect(calls[2].messages).toHaveLength(QUESTION.length + 5);
    expect(calls[2].messages.at(-1)).toEqual(finalAnswerNudge(QUESTION));
  });

  it('names the current question when it ends a long chat without tools, so an earlier topic is not answered', async () => {
    const thread: LLMMessage[] = [
      { role: 'system', content: 'Be helpful.' },
      { role: 'user', content: 'Ile kosztuje bilet na Wawel?' },
      { role: 'assistant', content: 'Bilet normalny kosztuje 95 zł.' },
      { role: 'user', content: 'A jaka będzie tam pogoda w sobotę?' },
    ];
    const nudge = finalAnswerNudge(thread).content;

    expect(nudge).toContain('"A jaka będzie tam pogoda w sobotę?"');
    expect(nudge).not.toContain('Wawel');
  });

  it('does not run the same call twice and tells the model to use the first result', async () => {
    const { generate } = scripted([
      CALCULATE_CALL,
      CALCULATE_CALL,
      'It is 391.',
    ]);
    const result = await loop(generate, { maxRounds: 3 });
    const toolResults = result.exchange.filter(
      (message) => message.role === 'tool'
    );
    expect(toolResults[0]!.content).toContain('391');
    expect(toolResults[1]!.content).toMatch(
      /^Error: you already made this exact call/
    );
    expect(result.uses.map((use) => use.status)).toEqual(['ok', 'error']);
  });

  it('asks whether to keep going once the time is up and answers when told to stop', async () => {
    let clock = 0;
    const { generate, calls } = scripted([
      CALCULATE_CALL,
      DATE_CALL,
      'Here is what I found.',
    ]);
    const keepGoing = jest.fn(
      async (_progress: { elapsedMs: number }) => false
    );
    const result = await loop(
      jest.fn(async (messages: LLMMessage[], withTools: boolean) => {
        clock += 50_000;
        return generate(messages, withTools);
      }),
      {
        maxRounds: 5,
        now: () => clock,
        checkIn: { everyMs: 75_000, keepGoing },
      }
    );
    expect(keepGoing).toHaveBeenCalledTimes(1);
    expect(keepGoing.mock.calls[0]![0]).toMatchObject({ elapsedMs: 100_000 });
    expect(result.outcome).toBe('time-cap');
    expect(result.result.response).toBe('Here is what I found.');
    expect(calls.at(-1)!.withTools).toBe(false);
  });

  it('keeps browsing when the user says so and asks again only after another period', async () => {
    let clock = 0;
    const { generate } = scripted([
      CALCULATE_CALL,
      DATE_CALL,
      CALCULATE_CALL.replace('17*23', '2+2'),
      'Done.',
    ]);
    const keepGoing = jest.fn(async (_progress: { elapsedMs: number }) => true);
    const result = await loop(
      jest.fn(async (messages: LLMMessage[], withTools: boolean) => {
        clock += 50_000;
        return generate(messages, withTools);
      }),
      {
        maxRounds: 5,
        now: () => clock,
        checkIn: { everyMs: 75_000, keepGoing },
      }
    );
    expect(result.outcome).toBe('answered');
    expect(keepGoing).toHaveBeenCalledTimes(1);
  });

  it('lets a tool marked repeatable run the same call again, since its argument can point somewhere new', async () => {
    const { generate } = scripted([CALCULATE_CALL, CALCULATE_CALL, 'Done.']);
    const toolSet = createChatTools({
      now: () => new Date(2026, 0, 1),
      readDeviceStatus: async () => ({
        batteryLevel: null,
        charging: null,
        freeStorageBytes: null,
        totalStorageBytes: null,
      }),
    });
    const calculator = toolSet.tools.find(
      (t) => t.schema.name === 'calculate'
    )!;
    const result = await loop(generate, {
      maxRounds: 3,
      toolSet: { ...toolSet, tools: [{ ...calculator, repeatable: true }] },
    });
    expect(result.uses.map((use) => use.status)).toEqual(['ok', 'ok']);
  });

  it('sends the same check back only once, then accepts the next answer', async () => {
    const { generate } = scripted([
      CALCULATE_CALL,
      'Too early.',
      'Checked answer.',
    ]);
    const beforeAnswer = jest.fn(() => 'Check it first.');
    const result = await loop(generate, { maxRounds: 5, beforeAnswer });
    expect(result.result.response).toBe('Checked answer.');
    expect(result.exchange.at(-1)).toEqual({
      role: 'user',
      content: 'Check it first.',
    });
    expect(
      result.exchange.filter((message) => message.content === 'Check it first.')
    ).toHaveLength(1);
  });

  it('sends back two different checks in turn, then accepts the answer', async () => {
    const { generate } = scripted([
      CALCULATE_CALL,
      'First try.',
      'Second try.',
      'Third try.',
    ]);
    const checks = ['Open a page.', 'Work it out.'];
    const result = await loop(generate, {
      maxRounds: 6,
      beforeAnswer: () => checks.shift() ?? null,
    });
    expect(result.result.response).toBe('Third try.');
    expect(
      result.exchange
        .filter((message) => message.role === 'user')
        .map((message) => message.content)
    ).toEqual(['Open a page.', 'Work it out.']);
  });

  it('tells the model how many steps are left when asked to', async () => {
    const { generate } = scripted([CALCULATE_CALL, DATE_CALL, 'Done.']);
    const result = await loop(generate, {
      maxRounds: 3,
      remindStepsLeft: true,
    });
    const toolResults = result.exchange.filter(
      (message) => message.role === 'tool'
    );
    expect(toolResults[0]!.content).toContain('(2 tool steps left.');
    expect(toolResults[1]!.content).toContain('(1 tool step left.');
  });

  it('reminds the model of the answer language after every tool result', async () => {
    const { generate } = scripted([CALCULATE_CALL, 'Done.']);
    const result = await loop(generate, {
      maxRounds: 3,
      remindStepsLeft: true,
      answerLanguageNote: ' (Answer in Urdu.)',
    });
    const [toolResult] = result.exchange.filter(
      (message) => message.role === 'tool'
    );
    expect(toolResult!.content).toMatch(/\(Answer in Urdu\.\)$/);
  });

  it('drops an older tool result to make room instead of stopping early', async () => {
    const { generate, calls } = scripted([CALCULATE_CALL, DATE_CALL, 'Done.']);
    const toolResults = (messages: LLMMessage[]) =>
      messages.filter(
        (message) =>
          message.role === 'tool' &&
          !String(message.content).startsWith('(older tool result dropped')
      ).length;
    const result = await loop(generate, {
      maxRounds: 4,
      fitsPrompt: (messages) => toolResults(messages) < 2,
    });
    expect(calls).toHaveLength(3);
    expect(toolResults(calls[2]!.messages)).toBe(1);
    expect(
      result.exchange.filter((m) => m.role === 'tool')[0]!.content
    ).toContain('391');
  });

  it('drops a result the model moved past with the same tool before an older result of another tool', async () => {
    const SECOND_CALCULATE_CALL = CALCULATE_CALL.replace('17*23', '2*3');
    const { generate, calls } = scripted([
      DATE_CALL,
      CALCULATE_CALL,
      SECOND_CALCULATE_CALL,
      'Done.',
    ]);
    const isDropped = (message: LLMMessage) =>
      String(message.content).startsWith('(older tool result dropped');
    const keptResults = (messages: LLMMessage[]) =>
      messages.filter(
        (message) => message.role === 'tool' && !isDropped(message)
      );
    await loop(generate, {
      maxRounds: 5,
      fitsPrompt: (messages) => keptResults(messages).length < 3,
    });
    const lastPrompt = calls[3]!.messages.filter((m) => m.role === 'tool');
    expect(lastPrompt.map(isDropped)).toEqual([false, true, false]);
  });

  it('strips a call the model still writes in its last answer', async () => {
    const { generate } = scripted([
      CALCULATE_CALL,
      `It is 391.\n${CALCULATE_CALL}`,
    ]);
    const result = await loop(generate, { maxRounds: 1 });
    expect(result.result.response).toBe('It is 391.');
  });

  it('falls back to a plain answer without tools when the call is malformed', async () => {
    const { generate, calls } = scripted([
      '<tool_call>{"name": "calculate", "arguments": {</tool_call>',
      'It is 391.',
    ]);
    const result = await loop(generate);
    expect(result).toMatchObject({
      outcome: 'malformed',
      result: { response: 'It is 391.' },
      exchange: [],
      uses: [],
    });
    expect(calls[1]).toEqual({ messages: QUESTION, withTools: false });
  });

  it('treats a call to a tool it was not given as malformed', async () => {
    const { generate } = scripted([
      '<tool_call>\n<function=send_email>\n</function>\n</tool_call>',
      'I cannot send email.',
    ]);
    const result = await loop(generate);
    expect(result.outcome).toBe('malformed');
    expect(result.result.response).toBe('I cannot send email.');
  });

  it('keeps earlier tool results when a later call is malformed', async () => {
    const { generate, calls } = scripted([
      CALCULATE_CALL,
      '<tool_call>garbage</tool_call>',
      '391.',
    ]);
    const result = await loop(generate);
    expect(result.outcome).toBe('malformed');
    expect(calls[2].messages).toHaveLength(QUESTION.length + 2);
    expect(calls[2].withTools).toBe(false);
  });

  it('passes a failing tool on to the model as an error result instead of ending the turn', async () => {
    const failing = toolSet();
    failing.tools[1] = {
      ...failing.tools[1],
      execute: async () => {
        throw new Error('boom');
      },
    };
    const { generate, calls } = scripted([CALCULATE_CALL, 'Sorry.']);
    const result = await loop(generate, { toolSet: failing });
    expect(result.uses[0].status).toBe('error');
    expect(calls[1].messages.at(-1)?.content).toBe(
      'Error: calculate failed: boom'
    );
    expect(result.result.response).toBe('Sorry.');
  });

  it('labels a tool use with the preview the tool gives of its arguments', async () => {
    const base = toolSet();
    const calculate = base.tools.find(
      (tool) => tool.schema.name === 'calculate'
    )!;
    const { generate } = scripted([CALCULATE_CALL, '391.']);
    const result = await loop(generate, {
      toolSet: {
        ...base,
        tools: [{ ...calculate, preview: () => 'seventeen times 23' }],
      },
    });
    expect(result.uses[0].argument).toBe('seventeen times 23');
  });

  it('marks a missing argument as an error the model can read', async () => {
    const { generate, calls } = scripted([
      '<tool_call>\n<function=calculate>\n</function>\n</tool_call>',
      'Which numbers?',
    ]);
    const result = await loop(generate);
    expect(result.uses[0].status).toBe('error');
    expect(calls[1].messages.at(-1)?.content).toMatch(/needs an "expression"/);
  });

  it('cuts a long tool result to its limit', async () => {
    const chatty = toolSet();
    chatty.tools[1] = {
      ...chatty.tools[1],
      execute: async () => 'x'.repeat(5000),
    };
    const { generate, calls } = scripted([CALCULATE_CALL, 'ok']);
    await loop(generate, { toolSet: chatty });
    expect(calls[1].messages.at(-1)?.content.length).toBe(1500);
  });

  it('stops after the tool when the user stopped the turn', async () => {
    let stopped = false;
    const stopping = toolSet();
    stopping.tools[1] = {
      ...stopping.tools[1],
      execute: async () => {
        stopped = true;
        return '391';
      },
    };
    const { generate, calls } = scripted([CALCULATE_CALL, 'never']);
    const result = await loop(generate, {
      toolSet: stopping,
      isStopped: () => stopped,
    });
    expect(result.outcome).toBe('stopped');
    expect(result.result.response).toBe('');
    expect(calls).toHaveLength(1);
  });

  it('hides a half-written call when the user stopped during it', async () => {
    const { generate } = scripted([
      'Let me check.\n<tool_call>\n<function=calc',
    ]);
    const result = await loop(generate, { isStopped: () => true });
    expect(result).toMatchObject({
      outcome: 'stopped',
      result: { response: 'Let me check.' },
    });
  });
});

describe('runToolLoop with actions', () => {
  const TIMER_CALL =
    '<tool_call>\n<function=set_timer>\n<parameter=minutes>\n10\n</parameter>\n</function>\n</tool_call>';

  const withTimer = () => {
    const setTimer = jest.fn(async () => true);
    const tools = createChatTools({
      now: () => new Date(2026, 10, 26),
      readDeviceStatus: async () => ({
        batteryLevel: null,
        charging: null,
        freeStorageBytes: null,
        totalStorageBytes: null,
      }),
      actions: {
        copyText: async () => {},
        openUrl: async () => true,
        openMap: async () => true,
        clock: { setTimer, setAlarm: async () => true },
      },
    });
    return { tools, setTimer };
  };

  it('runs an action only after the user confirms it', async () => {
    const { tools, setTimer } = withTimer();
    const confirmAction = jest.fn(async () => true);
    const { generate, calls } = scripted([TIMER_CALL, 'Timer started.']);
    const result = await loop(generate, { toolSet: tools, confirmAction });
    expect(confirmAction).toHaveBeenCalledWith({
      title: 'Start a timer?',
      detail: '10 min',
      confirmLabel: 'Start timer',
    });
    expect(setTimer).toHaveBeenCalledWith(600, 'Timer');
    expect(result.uses[0].status).toBe('ok');
    expect(calls[1].messages.at(-1)?.content).toMatch(/^Done: a 10 min timer/);
  });

  it('tells the model the user cancelled, and runs nothing', async () => {
    const { tools, setTimer } = withTimer();
    const { generate, calls } = scripted([TIMER_CALL, 'OK, no timer.']);
    const result = await loop(generate, {
      toolSet: tools,
      confirmAction: async () => false,
    });
    expect(setTimer).not.toHaveBeenCalled();
    expect(result.uses[0].status).toBe('cancelled');
    expect(calls[1].messages.at(-1)?.content).toMatch(
      /^Cancelled: the user tapped Cancel\. set_timer did not run and nothing was done\./
    );
    expect(result.result.response).toBe('OK, no timer.');
  });

  it('keeps one answer when the model starts a second one after a Cancel', async () => {
    const { tools } = withTimer();
    const { generate } = scripted([
      TIMER_CALL,
      'I did not set the timer because you cancelled it. Let me know if you want to try again.I was unable to set the timer because it was cancelled.',
    ]);
    const result = await loop(generate, {
      toolSet: tools,
      confirmAction: async () => false,
    });
    expect(result.result.response).toBe(
      'I did not set the timer because you cancelled it. Let me know if you want to try again.'
    );
  });

  it('leaves an answer with ordinary sentence breaks whole', () => {
    const text =
      'The page lists three plans. The cheapest one costs 5 USD. U.S. users pay no tax.';
    expect(withoutRestartedAnswer(text)).toBe(text);
  });

  it('treats a turn without a way to ask as a cancel', async () => {
    const { tools, setTimer } = withTimer();
    const { generate } = scripted([TIMER_CALL, 'No timer.']);
    const result = await loop(generate, { toolSet: tools });
    expect(setTimer).not.toHaveBeenCalled();
    expect(result.uses[0].status).toBe('cancelled');
  });

  it('does not ask the user about an action with a bad argument', async () => {
    const { tools } = withTimer();
    const confirmAction = jest.fn(async () => true);
    const { generate, calls } = scripted([
      '<tool_call>\n<function=set_timer>\n<parameter=minutes>\nsoon\n</parameter>\n</function>\n</tool_call>',
      'How long?',
    ]);
    const result = await loop(generate, { toolSet: tools, confirmAction });
    expect(confirmAction).not.toHaveBeenCalled();
    expect(result.uses[0].status).toBe('error');
    expect(calls[1].messages.at(-1)?.content).toMatch(/not a timer length/);
  });

  it('never shows the card again after a Cancel, so the answer comes without tools', async () => {
    const { tools, setTimer } = withTimer();
    const confirmAction = jest.fn(async () => false);
    const { generate, calls } = scripted([TIMER_CALL, 'OK, no timer.']);
    const result = await loop(generate, { toolSet: tools, confirmAction });
    expect(result.outcome).toBe('declined');
    expect(calls.map((call) => call.withTools)).toEqual([true, false]);
    expect(confirmAction).toHaveBeenCalledTimes(1);
    expect(setTimer).not.toHaveBeenCalled();
  });

  describe("a call made in the model's place", () => {
    const calculateInstead = () => ({
      name: 'calculate',
      arguments: { expression: '17*23' },
    });

    it('runs the tool when the model answers without calling it, then lets it answer', async () => {
      const { generate, calls } = scripted([
        'I will work it out.',
        'It is 391.',
      ]);
      const result = await loop(generate, { callInstead: calculateInstead });

      expect(result.uses.map((use) => use.name)).toEqual(['calculate']);
      expect(calls[1].messages.at(-1)?.content).toBe('17*23 = 391');
      expect(result.result.response).toBe('It is 391.');
    });

    it('waits until the send-backs have been tried', async () => {
      const { generate } = scripted(['No.', 'Still no.', 'It is 391.']);
      const result = await loop(generate, {
        maxRounds: 4,
        beforeAnswer: (uses) =>
          uses.length === 0 ? 'Please calculate.' : null,
        callInstead: (uses) => (uses.length === 0 ? calculateInstead() : null),
      });

      expect(result.exchange[0]).toEqual({
        role: 'user',
        content: 'Please calculate.',
      });
      expect(result.uses.map((use) => use.name)).toEqual(['calculate']);
    });

    it('steps in only once in a turn', async () => {
      const { generate } = scripted(['First.', 'Second.']);
      const callInstead = jest.fn(calculateInstead);
      const result = await loop(generate, { callInstead });

      expect(callInstead).toHaveBeenCalledTimes(1);
      expect(result.result.response).toBe('Second.');
    });

    it('leaves a turn alone when the model called a tool itself', async () => {
      const { generate } = scripted([CALCULATE_CALL, 'It is 391.']);
      const callInstead = jest.fn(() => null);
      const result = await loop(generate, { callInstead });

      expect(result.uses).toHaveLength(1);
      expect(result.result.response).toBe('It is 391.');
    });
  });
});
