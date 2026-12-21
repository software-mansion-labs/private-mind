import { useLLMStore } from '../store/llmStore';
import { LLMEngine } from '../utils/llmEngine';
import * as chatRepository from '../database/chatRepository';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useSettingsStore } from '../store/settingsStore';
import { createChatTools, type ChatToolSet } from '../utils/tools/chatTools';
import { useToolConfirmationStore } from '../store/toolConfirmationStore';
import { prepareMessagesForLLM } from '../utils/promptUtils';

jest.mock('../modules/memory-probe', () => ({
  isPhysFootprintAvailable: () => false,
  isMemoryMetricAvailable: () => false,
  memorySampleIntervalMs: () => 250,
  getPhysFootprintBytes: () => null,
  getMemoryFootprintBytes: () => null,
  releaseMlxCache: jest.fn(),
}));
jest.mock('../database/chatRepository');
jest.mock('../utils/llmEngine', () => ({ LLMEngine: { load: jest.fn() } }));
jest.mock('../utils/Feedback', () => ({ Feedback: { firstToken: jest.fn() } }));
jest.mock('../utils/promptUtils', () => ({
  prepareMessagesForLLM: jest.fn(() => [
    { role: 'system', content: 'You are helpful.' },
    { role: 'user', content: 'What is 17*23?' },
  ]),
  answerLanguageAnchor: jest.fn(() => ''),
  focusedRetrySystemPrompt: jest.fn(() => ''),
  finalAnswerSystemPrompt: jest.fn(() => ''),
  finalAnswerPrompt: jest.requireActual('../utils/promptUtils')
    .finalAnswerPrompt,
  answerLanguageOf: jest.requireActual('../utils/promptUtils').answerLanguageOf,
}));
jest.mock('../utils/cpuSupport', () => ({
  cpuLacksLseAtomics: () => Promise.resolve(false),
}));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn().mockResolvedValue({ isConnected: true }) },
}));

const CALCULATE_CALL =
  '<tool_call>\n<function=calculate>\n<parameter=expression>\n17*23\n</parameter>\n</function>\n</tool_call>';

const model = {
  id: 1,
  modelName: 'LFM 3 - 1.7B',
  family: 'LFM 3',
  source: 'remote' as const,
  isDownloaded: true,
  modelPath: 'https://example.com/model.pte',
  tokenizerPath: 'https://example.com/tokenizer.json',
  tokenizerConfigPath: 'https://example.com/tokenizer_config.json',
  thinking: true,
};

const settings = { systemPrompt: '', thinkingEnabled: false };
const mockLoad = LLMEngine.load as jest.Mock;
const mockPersistMessage = chatRepository.persistMessage as jest.Mock;

let onToken: (token: string) => void = () => {};
let instance: ReturnType<typeof makeInstance>;

const makeInstance = () => ({
  generate: jest.fn(),
  interrupt: jest.fn(),
  delete: jest.fn(),
  configure: jest.fn(),
  getGeneratedTokenCount: jest.fn(() => 10),
  getPromptTokensCount: jest.fn(() => 0),
  lastGenerationStalled: jest.fn(() => false),
  setChatTemplateFlags: jest.fn(),
});

const flushFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const toolSet = (): ChatToolSet =>
  createChatTools({
    now: () => new Date(2026, 10, 26, 9, 0),
    readDeviceStatus: async () => ({
      batteryLevel: 0.5,
      charging: false,
      freeStorageBytes: null,
      totalStorageBytes: null,
    }),
  });

const sourcesWith = (tools?: ChatToolSet) => async () => ({
  context: [] as string[],
  sourceDocuments: [],
  preferredSourceDocuments: [],
  toolSet: tools,
});

const streamed = (text: string) => async () => {
  for (const token of text.match(/.{1,4}/gs) ?? []) onToken(token);
  await flushFrame();
  return text;
};

const persistedAnswer = () =>
  mockPersistMessage.mock.calls
    .map(([, message]) => message)
    .find((message) => message.role === 'assistant');

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  instance = makeInstance();
  mockLoad.mockImplementation(async (_sources, callback) => {
    onToken = callback;
    return instance as unknown as LLMEngine;
  });
  useSettingsStore.setState({ hasHydrated: true, customSystemPrompt: '' });
  useLLMStore.setState({
    isLoading: false,
    isGenerating: false,
    isProcessingPrompt: false,
    isBenchmarking: false,
    db: {} as unknown as SQLiteDatabase,
    model: null,
    activeChatId: 1,
    activeChatMessages: [],
    generationError: null,
  });
  await useLLMStore.getState().loadModel(model);
  instance.generate.mockClear();
  mockPersistMessage.mockResolvedValue(7);
});

afterEach(async () => {
  await flushFrame();
  jest.restoreAllMocks();
});

describe('sendChatMessage with tools', () => {
  it('runs the tool the model called and keeps the answer written from its result', async () => {
    instance.generate
      .mockImplementationOnce(streamed(CALCULATE_CALL))
      .mockImplementationOnce(streamed('17 × 23 is 391.'));

    await useLLMStore
      .getState()
      .sendChatMessage('What is 17*23?', 1, sourcesWith(toolSet()), settings);

    const [firstRound, secondRound] = instance.generate.mock.calls;
    expect(
      firstRound[1].tools.map((tool: { name: string }) => tool.name)
    ).toEqual([
      'get_current_datetime',
      'calculate',
      'get_device_status',
      'convert_time',
      'convert_units',
    ]);
    expect(firstRound[0][0].content).toContain('You can call the tools below.');
    expect(secondRound[0].slice(-1)).toEqual([
      { role: 'tool', content: '17*23 = 391', toolName: 'calculate' },
    ]);
    expect(persistedAnswer()).toMatchObject({
      content: '17 × 23 is 391.',
      retrievalStats: {
        tools: [{ name: 'calculate', argument: '17*23', status: 'ok' }],
      },
    });
  });

  it('asks again when the answer redoes the sum and drops the calculator result', async () => {
    instance.generate
      .mockImplementationOnce(streamed(CALCULATE_CALL))
      .mockImplementationOnce(streamed('17 × 23 comes to 3,910.'))
      .mockImplementation(streamed('17 × 23 is 391.'));

    await useLLMStore
      .getState()
      .sendChatMessage('What is 17*23?', 1, sourcesWith(toolSet()), settings);

    const retry = instance.generate.mock.calls[2]![0] as {
      role: string;
      content: string;
    }[];
    expect(retry.at(-1)?.content).toContain('calculate returned: 391');
    expect(persistedAnswer()?.content).toBe('17 × 23 is 391.');
  });

  it('rewrites an answer that shows its working into the conclusion alone', async () => {
    instance.generate
      .mockImplementationOnce(streamed(CALCULATE_CALL))
      .mockImplementationOnce(
        streamed(
          'We need to answer: what is 17*23? The tool result says 391, so 17 × 23 is 391.'
        )
      )
      .mockImplementation(streamed('17 × 23 is 391.'));

    await useLLMStore
      .getState()
      .sendChatMessage('What is 17*23?', 1, sourcesWith(toolSet()), settings);

    const rewrite = instance.generate.mock.calls[2]![0] as {
      role: string;
      content: string;
    }[];
    expect(rewrite).toHaveLength(2);
    expect(rewrite[1]?.content).toContain('Draft:\nWe need to answer');
    expect(persistedAnswer()?.content).toBe('17 × 23 is 391.');
  });

  it('retries an agent answer with everything the tools returned, not lines picked from the last page', async () => {
    const pageTool: ChatToolSet = {
      guidance: '',
      tools: [
        {
          schema: {
            name: 'open_page',
            description: 'Open a page.',
            parameters: { type: 'object', properties: {}, required: [] },
          },
          label: 'Opened a page',
          kind: 'info',
          execute: async () =>
            'Page: Muzeum Narodowe\nBilet normalny 45 zł\nBilet ulgowy 35 zł',
        },
      ],
    };
    instance.generate
      .mockImplementationOnce(
        streamed('<tool_call>\n<function=open_page>\n</function>\n</tool_call>')
      )
      .mockImplementationOnce(
        streamed('Źródła nie podają ceny biletu normalnego.')
      )
      .mockImplementation(streamed('Bilet normalny kosztuje 45 zł.'));

    await useLLMStore.getState().sendChatMessage(
      'Ile kosztuje bilet normalny do Muzeum Narodowego?',
      1,
      async () => ({
        ...(await sourcesWith(pageTool)()),
        webIntentKind: 'price' as const,
      }),
      settings
    );

    const retry = instance.generate.mock.calls[2]![0] as {
      role: string;
      content: string;
    }[];
    expect(retry.some((message) => message.role === 'tool')).toBe(true);
    expect(persistedAnswer()?.content).toBe('Bilet normalny kosztuje 45 zł.');
  });

  it('keeps prices an earlier answer in the chat gave when the reply works out a figure from them', async () => {
    const yearlyCall =
      '<tool_call>\n<function=calculate>\n<parameter=expression>\n(66.80-63)*12\n</parameter>\n</function>\n</tool_call>';
    const answer =
      'Der alte Preis war 63 Euro, der neue ist 66,80 Euro. Im Jahr zahlen Sie 45,60 Euro mehr.';
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'Was kostet das Ticket?' },
      {
        role: 'assistant',
        content: 'Bis Dezember 63 Euro im Monat, ab Januar 66,80 Euro.',
      },
      { role: 'user', content: 'Wie viel mehr zahle ich im Jahr?' },
    ]);
    instance.generate
      .mockImplementationOnce(streamed(yearlyCall))
      .mockImplementation(streamed(answer));

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Wie viel mehr zahle ich im Jahr?',
        1,
        sourcesWith(toolSet()),
        settings
      );

    expect(persistedAnswer()?.content).toBe(answer);
  });

  it('tells the reduced retry that browsing failed when the web agent turn breaks', async () => {
    instance.generate
      .mockImplementationOnce(async () => {
        throw new Error('prompt too long');
      })
      .mockImplementation(streamed('I could not confirm that.'));

    await useLLMStore
      .getState()
      .sendChatMessage(
        'What is the newest iPhone?',
        1,
        sourcesWith({ ...toolSet(), maxRounds: 3 }),
        settings
      );

    const retryOptions = (prepareMessagesForLLM as jest.Mock).mock.calls.at(
      -1
    )![4];
    expect(retryOptions.webSearchFailed).toBe(true);
  });

  it('never shows the streamed tool call in the chat', async () => {
    const seen: string[] = [];
    instance.generate
      .mockImplementationOnce(async () => {
        await streamed(CALCULATE_CALL)();
        seen.push(useLLMStore.getState().activeChatMessages.at(-1)!.content);
        return CALCULATE_CALL;
      })
      .mockImplementationOnce(streamed('It is 391.'));

    await useLLMStore
      .getState()
      .sendChatMessage('What is 17*23?', 1, sourcesWith(toolSet()), settings);

    expect(seen).toEqual(['']);
    expect(useLLMStore.getState().activeChatMessages.at(-1)).toMatchObject({
      content: 'It is 391.',
      retrievalStats: { tools: [{ name: 'calculate' }] },
    });
  });

  it('answers without tools when the call is malformed, instead of leaving the turn stuck', async () => {
    instance.generate
      .mockImplementationOnce(
        streamed('<tool_call>{"name": "calculate", "arguments": {</tool_call>')
      )
      .mockImplementationOnce(streamed('It is 391.'));

    await useLLMStore
      .getState()
      .sendChatMessage('What is 17*23?', 1, sourcesWith(toolSet()), settings);

    expect(instance.generate.mock.calls[1][1].tools).toBeUndefined();
    expect(persistedAnswer()?.content).toBe('It is 391.');
    expect(useLLMStore.getState().isGenerating).toBe(false);
  });

  it('streams a direct answer once, with the tools listed but none called', async () => {
    instance.generate.mockImplementationOnce(
      streamed('Hello! How can I help?')
    );

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Tell me a fun fact.',
        1,
        sourcesWith(toolSet()),
        settings
      );

    const roundsWithTools = instance.generate.mock.calls.filter(
      ([, options]) => options?.tools
    );
    expect(roundsWithTools).toHaveLength(1);
    expect(persistedAnswer()).toMatchObject({
      content: 'Hello! How can I help?',
    });
    expect(persistedAnswer()?.retrievalStats?.tools).toBeUndefined();
  });

  it('leaves a turn without a tool set on the plain path', async () => {
    instance.generate.mockImplementationOnce(streamed('Hello!'));

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Tell me a fun fact.',
        1,
        sourcesWith(undefined),
        settings
      );

    expect(instance.generate.mock.calls[0][1].tools).toBeUndefined();
    expect(instance.generate.mock.calls[0][0][0].content).toBe(
      'You are helpful.'
    );
  });

  describe('an action', () => {
    const TIMER_CALL =
      '<tool_call>\n<function=set_timer>\n<parameter=minutes>\n10\n</parameter>\n</function>\n</tool_call>';
    let setTimer: jest.Mock;

    const actionTools = (): ChatToolSet => {
      setTimer = jest.fn(async () => true);
      return createChatTools({
        now: () => new Date(2026, 10, 26, 9, 0),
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
    };

    const answerCardWith = (confirmed: boolean) =>
      useToolConfirmationStore.subscribe((state) => {
        if (state.pending) state.respond(confirmed);
      });

    afterEach(() => useToolConfirmationStore.setState({ pending: null }));

    it('waits for the tap on the card, then runs and reports it', async () => {
      const unsubscribe = answerCardWith(true);
      instance.generate
        .mockImplementationOnce(streamed(TIMER_CALL))
        .mockImplementationOnce(streamed('Your 10-minute timer is running.'));

      await useLLMStore
        .getState()
        .sendChatMessage(
          'Set a 10 minute timer',
          1,
          sourcesWith(actionTools()),
          settings
        );
      unsubscribe();

      expect(setTimer).toHaveBeenCalledWith(600, 'Timer');
      expect(persistedAnswer()?.retrievalStats?.tools).toEqual([
        expect.objectContaining({ name: 'set_timer', status: 'ok' }),
      ]);
    });

    it('records a cancel and lets the model answer without running it', async () => {
      const unsubscribe = answerCardWith(false);
      instance.generate
        .mockImplementationOnce(streamed(TIMER_CALL))
        .mockImplementationOnce(streamed('OK, I did not set a timer.'));

      await useLLMStore
        .getState()
        .sendChatMessage(
          'Set a 10 minute timer',
          1,
          sourcesWith(actionTools()),
          settings
        );
      unsubscribe();

      expect(setTimer).not.toHaveBeenCalled();
      expect(instance.generate.mock.calls[1][0].at(-1).content).toMatch(
        /^Cancelled:/
      );
      expect(persistedAnswer()).toMatchObject({
        content: 'OK, I did not set a timer.',
        retrievalStats: {
          tools: [expect.objectContaining({ status: 'cancelled' })],
        },
      });
    });

    it('cancels the card when the user stops the turn', async () => {
      const unsubscribe = useToolConfirmationStore.subscribe((state) => {
        if (state.pending) useLLMStore.getState().interrupt();
      });
      instance.generate.mockImplementationOnce(streamed(TIMER_CALL));

      await useLLMStore
        .getState()
        .sendChatMessage(
          'Set a 10 minute timer',
          1,
          sourcesWith(actionTools()),
          settings
        );
      unsubscribe();

      expect(setTimer).not.toHaveBeenCalled();
      expect(useToolConfirmationStore.getState().pending).toBeNull();
      expect(useLLMStore.getState().isGenerating).toBe(false);
    });
  });

  it('stops a reply that runs away repeating one word and keeps the answer before it', async () => {
    const answer = 'दिल्ली से मुंबई का किराया ₹1,200 है।';
    const runaway = `${answer} ${'रुपता '.repeat(300)}`;
    let sent = '';
    instance.generate.mockImplementation(async () => {
      for (const token of runaway.match(/.{1,4}/gs) ?? []) {
        if (instance.interrupt.mock.calls.length > 0) break;
        onToken(token);
        sent += token;
      }
      await flushFrame();
      return sent;
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'दिल्ली से मुंबई का किराया?',
        1,
        sourcesWith(),
        settings
      );

    expect(sent.length).toBeLessThan(runaway.length / 4);
    const saved = persistedAnswer()?.content ?? '';
    expect(saved).toContain('₹1,200');
    expect(saved.split('रुपता').length - 1).toBeLessThan(3);
  });

  it('rewrites an answer from a tool turn that slips into Chinese characters', async () => {
    instance.generate
      .mockImplementationOnce(streamed(CALCULATE_CALL))
      .mockImplementationOnce(streamed('17 × 23 ergibt 391平均.'))
      .mockImplementation(streamed('17 × 23 ergibt 391.'));

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Wie viel ist 17*23?',
        1,
        sourcesWith(toolSet()),
        settings
      );

    expect(persistedAnswer()?.content).toBe('17 × 23 ergibt 391.');
  });
});
