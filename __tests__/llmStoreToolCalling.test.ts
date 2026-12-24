import { useLLMStore } from '../store/llmStore';
import { LLMEngine } from '../utils/llmEngine';
import * as chatRepository from '../database/chatRepository';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useSettingsStore } from '../store/settingsStore';
import { createChatTools, type ChatToolSet } from '../utils/tools/chatTools';
import { useToolConfirmationStore } from '../store/toolConfirmationStore';
import { getLocales } from 'expo-localization';
import { estimatePromptTokens } from '../constants/context-window';
import { toolPromptLayout } from '../constants/tool-calling';
import * as memoryHeadroom from '../utils/memoryHeadroom';
import AsyncStorage from '@react-native-async-storage/async-storage';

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
  focusedRetrySystemPrompt: jest.fn(() => ''),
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
  toolPrefix: jest.fn((): unknown => null),
  primeToolPrefix: jest.fn(async (_prefix: unknown) => 0),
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
      'convert_units',
    ]);
    expect(firstRound[0][0].content).toContain('You can call the tools below.');
    expect(secondRound[0].slice(-1)).toEqual([
      {
        role: 'tool',
        content: '17*23 = 391 (Answer in English.)',
        toolName: 'calculate',
      },
    ]);
    expect(persistedAnswer()).toMatchObject({
      content: '17 × 23 is 391.',
      retrievalStats: {
        tools: [{ name: 'calculate', argument: '17*23', status: 'ok' }],
      },
    });
  });

  it('does not hold an answer beside a date result to the source checks written for retrieved passages', async () => {
    instance.generate
      .mockImplementationOnce(
        streamed(
          '<tool_call>\n<function=get_current_datetime>\n</function>\n</tool_call>'
        )
      )
      .mockImplementationOnce(
        streamed(
          'Nie mogę określić, czy Twój telefon się teraz ładuje, na podstawie dostępnych informacji. Sprawdź to w ustawieniach baterii.'
        )
      )
      .mockImplementation(streamed('Telefon się nie ładuje.'));

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Czy mój telefon się teraz ładuje?',
        1,
        sourcesWith(toolSet()),
        settings
      );

    const retried = instance.generate.mock.calls.some(([messages]) =>
      (messages as { content: string }[]).some((message) =>
        /The sources do discuss|The block does contain a figure/.test(
          message.content
        )
      )
    );
    expect(retried).toBe(false);
  });

  it('keeps the first answer after a calculator turn instead of refining it', async () => {
    instance.generate
      .mockImplementationOnce(streamed(CALCULATE_CALL))
      .mockImplementationOnce(streamed('The result of 17 times 23 is 391.'))
      .mockImplementation(streamed('Wynik to 391.'));

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Ile to jest 17 razy 23?',
        1,
        sourcesWith(toolSet()),
        settings
      );

    const refined = instance.generate.mock.calls.some(([messages]) =>
      (messages as { content: string }[]).some((message) =>
        message.content.includes('written in the wrong language')
      )
    );
    expect(refined).toBe(false);
    expect(persistedAnswer()?.content).toBe(
      'The result of 17 times 23 is 391.'
    );
  });

  it('still asks again when a document search held the figure the answer says is missing', async () => {
    const documentTools = createChatTools({
      now: () => new Date(2026, 11, 4, 9, 0),
      readDeviceStatus: async () => ({
        batteryLevel: 0.5,
        charging: false,
        freeStorageBytes: null,
        totalStorageBytes: null,
      }),
      searchDocuments: async () =>
        '2. Rent. The rent is 2,400 PLN per month, paid by the 10th day of each month.',
    });
    instance.generate
      .mockImplementationOnce(
        streamed(
          '<tool_call>\n<function=search_documents>\n<parameter=query>\nrent\n</parameter>\n</function>\n</tool_call>'
        )
      )
      .mockImplementationOnce(
        streamed('Your documents do not say how much the rent is.')
      )
      .mockImplementation(streamed('The rent is 2,400 PLN per month.'));

    await useLLMStore
      .getState()
      .sendChatMessage(
        'How much is the monthly rent in my contract?',
        1,
        sourcesWith(documentTools),
        settings
      );

    expect(persistedAnswer()?.content).toBe('The rent is 2,400 PLN per month.');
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

  it('leaves room in the window for the tool schemas when it caps a tool round', async () => {
    instance.generate
      .mockImplementationOnce(
        streamed('<tool_call>{"name": "calculate", "arguments": {</tool_call>')
      )
      .mockImplementationOnce(streamed('It is 391.'));

    await useLLMStore
      .getState()
      .sendChatMessage('What is 17*23?', 1, sourcesWith(toolSet()), settings);

    const [toolRound, plainRound] = instance.generate.mock.calls;
    const schemaTokens = estimatePromptTokens(
      ` ${JSON.stringify(toolRound[1].tools)}`
    );
    expect(plainRound[0]).toEqual(toolRound[0]);
    expect(plainRound[1].maxNewTokens - toolRound[1].maxNewTokens).toBe(
      schemaTokens
    );
  });

  it('shows nothing while a round could still turn out to be a call or reasoning, then the answer once', async () => {
    const seen: string[] = [];
    instance.generate.mockImplementationOnce(async () => {
      await streamed('Hello! How can I help?')();
      seen.push(useLLMStore.getState().activeChatMessages.at(-1)!.content);
      return 'Hello! How can I help?';
    });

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
    expect(seen).toEqual(['']);
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Hello! How can I help?'
    );
  });

  it('streams a long direct answer once it has run past the length reasoning or a call would take', async () => {
    const story = Array.from(
      { length: 60 },
      (_, index) => `Sentence number ${index} of a long story. `
    ).join('');
    const seen: string[] = [];
    instance.generate.mockImplementationOnce(async () => {
      await streamed(story)();
      seen.push(useLLMStore.getState().activeChatMessages.at(-1)!.content);
      return story;
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Tell me a long story.',
        1,
        sourcesWith(toolSet()),
        settings
      );

    expect(seen[0].length).toBeGreaterThan(800);
    expect(story.startsWith(seen[0].trim())).toBe(true);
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
          openMap: async () => 'launched' as const,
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

    it('records a cancel and answers it in the question language without asking the model', async () => {
      const unsubscribe = answerCardWith(false);
      instance.generate.mockImplementationOnce(streamed(TIMER_CALL));

      await useLLMStore
        .getState()
        .sendChatMessage(
          'Ustaw minutnik na 10 minut, żebym nie przypaliła makaronu.',
          1,
          sourcesWith(actionTools()),
          settings
        );
      unsubscribe();

      expect(setTimer).not.toHaveBeenCalled();
      const answeredTheCancel = instance.generate.mock.calls.some(
        ([messages]: [{ content: unknown }[]]) =>
          String(messages.at(-1)?.content ?? '').startsWith('Cancelled:')
      );
      expect(answeredTheCancel).toBe(false);
      expect(persistedAnswer()).toMatchObject({
        content: 'Anulowano. Nic nie zostało zrobione.',
        retrievalStats: {
          tools: [expect.objectContaining({ status: 'cancelled' })],
        },
      });
    });

    it('answers a cancel in the phone language when the user asked for a translation', async () => {
      const phoneBeforeTest = getLocales();
      jest
        .mocked(getLocales)
        .mockReturnValue([
          { ...phoneBeforeTest[0], languageCode: 'pl', languageTag: 'pl' },
        ]);
      const unsubscribe = answerCardWith(false);
      instance.generate.mockImplementationOnce(streamed(TIMER_CALL));

      await useLLMStore
        .getState()
        .sendChatMessage(
          'Przetłumacz na angielski „makaron” i ustaw minutnik na 10 minut.',
          1,
          sourcesWith(actionTools()),
          settings
        );
      unsubscribe();

      const answeredTheCancel = instance.generate.mock.calls.some(
        ([messages]: [{ content: unknown }[]]) =>
          String(messages.at(-1)?.content ?? '').startsWith('Cancelled:')
      );
      jest.mocked(getLocales).mockReturnValue(phoneBeforeTest);
      expect(answeredTheCancel).toBe(false);
      expect(persistedAnswer()?.content).toBe(
        'Anulowano. Nic nie zostało zrobione.'
      );
    });

    it('lets the model answer a cancel when the question language is unclear', async () => {
      const unsubscribe = answerCardWith(false);
      instance.generate
        .mockImplementationOnce(streamed(TIMER_CALL))
        .mockImplementationOnce(streamed('OK, no timer.'));

      await useLLMStore
        .getState()
        .sendChatMessage('⏱ 10', 1, sourcesWith(actionTools()), settings);
      unsubscribe();

      const answeredTheCancel = instance.generate.mock.calls.some(
        ([messages]: [{ content: unknown }[]]) =>
          String(messages.at(-1)?.content ?? '').startsWith('Cancelled:')
      );
      expect(answeredTheCancel).toBe(true);
      expect(persistedAnswer()).toMatchObject({ content: 'OK, no timer.' });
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
});

describe('priming the tool prefix', () => {
  const PREFIX = {
    system: { role: 'system', content: 'tools' },
    tools: [],
    enableThinking: false,
  };
  const TOOL_PREFIX_KEY = 'llm.toolPrefix.v1';
  const settle = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
    await flushFrame();
  };
  const sendToolAnswer = async () => {
    instance.generate.mockImplementationOnce(streamed('Done.'));
    await useLLMStore
      .getState()
      .sendChatMessage(
        'What is 17*23?',
        1,
        sourcesWith({ ...toolSet(), allowed: ['calculate'] }),
        settings
      );
    await settle();
  };
  const loadAgain = async () => {
    instance = makeInstance();
    await useLLMStore.getState().loadModel(model, true);
    await settle();
  };
  const withHeadroom = (has: boolean) =>
    jest.spyOn(memoryHeadroom, 'hasHeadroomFor').mockReturnValue(has);

  beforeEach(async () => {
    toolPromptLayout.stablePrefix = true;
    await AsyncStorage.clear();
    instance.toolPrefix.mockReturnValue(PREFIX);
  });

  afterEach(() => {
    toolPromptLayout.stablePrefix = false;
  });

  it('primes the tool prefix after a finished tool-enabled answer when there is headroom', async () => {
    const headroom = withHeadroom(true);

    await sendToolAnswer();

    expect(headroom).toHaveBeenCalledWith('toolPrefix');
    expect(instance.primeToolPrefix).toHaveBeenCalledWith(PREFIX);
  });

  it('does not prime the tool prefix after an answer when headroom is missing, and still keeps the answer', async () => {
    const headroom = withHeadroom(false);

    await sendToolAnswer();

    expect(headroom).toHaveBeenCalledWith('toolPrefix');
    expect(instance.primeToolPrefix).not.toHaveBeenCalled();
    expect(persistedAnswer()).toMatchObject({ content: 'Done.' });
    expect(useLLMStore.getState().isGenerating).toBe(false);
  });

  it('primes the remembered tool prefix on model load when there is headroom, without the plain warm-up', async () => {
    await AsyncStorage.setItem(
      TOOL_PREFIX_KEY,
      JSON.stringify({ ...PREFIX, modelName: model.modelName })
    );
    withHeadroom(true);

    await loadAgain();

    expect(instance.primeToolPrefix).toHaveBeenCalledWith(
      expect.objectContaining({ modelName: model.modelName })
    );
    expect(instance.generate).not.toHaveBeenCalled();
  });

  it('skips priming the remembered tool prefix on model load when headroom is missing, and does not run the plain warm-up', async () => {
    await AsyncStorage.setItem(
      TOOL_PREFIX_KEY,
      JSON.stringify({ ...PREFIX, modelName: model.modelName })
    );
    withHeadroom(false);

    await loadAgain();

    expect(instance.primeToolPrefix).not.toHaveBeenCalled();
    expect(instance.generate).not.toHaveBeenCalled();
    expect(useLLMStore.getState().isLoading).toBe(false);
  });
});
