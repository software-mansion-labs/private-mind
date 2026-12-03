import type { Message } from '../database/chatRepository';
import type { Model } from '../database/modelRepository';
import { recordAnswerTrace } from '../utils/answerTrace';
import {
  discardPausedRun,
  refreshResumableReport,
  DEV_BENCHMARK_SEED,
  runDevBenchmark,
  stopDevBenchmark,
} from '../utils/devBenchmark/runner';
import {
  BASE_CHAT_SCENARIO,
  DOCUMENT_SCENARIO,
  retryTimeoutMs,
} from '../utils/devBenchmark/scenarios';
import type { Scenario } from '../utils/devBenchmark/types';
import { rememberModelContextCapacity } from '../utils/modelContextCapacity';
import { useDevBenchmarkStore } from '../store/devBenchmarkStore';
import { unlink, writtenFiles } from '../__mocks__/react-native-fs';

jest.mock('../utils/devBenchmark/scenarios', () => {
  const actual = jest.requireActual('../utils/devBenchmark/scenarios');
  return {
    ...actual,
    DEV_BENCHMARK_SCENARIOS: [actual.BASE_CHAT_SCENARIO],
  };
});

const mockRunReverbPhase = jest.fn();

jest.mock('../utils/devBenchmark/reverbPhase', () => ({
  ...jest.requireActual('../utils/devBenchmark/reverbPhase'),
  runReverbPhase: (...args: unknown[]) => mockRunReverbPhase(...args),
}));

const runScenarios = (scenarios: Scenario[]) => {
  const list: Scenario[] = jest.requireMock(
    '../utils/devBenchmark/scenarios'
  ).DEV_BENCHMARK_SCENARIOS;
  list.splice(0, list.length, ...scenarios);
};

const DOCUMENT_SOURCE_ID = 55;
const mockSources: { id: number; name: string }[] = [];
const mockSourceStore = {
  get sources() {
    return mockSources;
  },
  addSource: jest.fn(
    async (source: { name: string }, _uri: string, ..._rest: unknown[]) => {
      mockSources.push({ id: DOCUMENT_SOURCE_ID, name: source.name });
      return { success: true, sourceId: DOCUMENT_SOURCE_ID };
    }
  ),
  deleteSource: jest.fn(async (source: { id: number }) => {
    mockSources.splice(
      mockSources.findIndex((item) => item.id === source.id),
      1
    );
  }),
};

jest.mock('../store/sourceStore', () => ({
  useSourceStore: { getState: () => mockSourceStore },
}));

const mockBuildMessageSources = jest.fn(async () => ({
  context: ['The project codename is Blue Heron.'],
  sourceDocuments: [],
  preferredSourceDocuments: [],
}));

jest.mock('../utils/messageSources', () => ({
  ...jest.requireActual('../utils/messageSources'),
  buildMessageSources: (...args: unknown[]) =>
    mockBuildMessageSources(...(args as [])),
}));

jest.mock('../components/chat-screen/send/gatherWebSources', () => ({
  gatherWebSources: async () => null,
}));

jest.mock('../database/keywordIndex', () => ({
  removeDocumentFromKeywordIndex: jest.fn(async () => undefined),
}));

const mockSourcesAtSend: { context: string[]; documentName?: string }[] = [];

const GB = 1024 ** 3;

const mockMessages = new Map<number, Message[]>();
const mockDigests = new Map<number, string>();
let mockMessageId = 0;
let mockChatId = 100;

jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(),
}));

jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: {
    getUniqueIdSync: () => 'device-a',
    isEmulatorSync: () => false,
    getModel: () => 'Pixel 9',
    getSystemVersion: () => '16',
    getVersion: () => '1.3.1',
    getBuildNumber: () => '42',
    getTotalMemorySync: () => 8 * 1024 ** 3,
    getFreeDiskStorage: jest.fn(async () => 3 * 1024 ** 3),
  },
}));

jest.mock('../utils/network', () => ({
  isDeviceOnline: jest.fn(async () => true),
}));

jest.mock('../database/chatRepository', () => ({
  createChat: jest.fn(async () => {
    mockChatId += 1;
    mockMessages.set(mockChatId, []);
    return mockChatId;
  }),
  deleteMessagesAfter: jest.fn(
    async (_db: unknown, chatId: number, messageId: number) => {
      mockMessages.set(
        chatId,
        (mockMessages.get(chatId) ?? []).filter(
          (message) => message.id <= messageId
        )
      );
    }
  ),
  getChatDigest: jest.fn(
    async (_db: unknown, chatId: number) => mockDigests.get(chatId) ?? null
  ),
  getChatMessages: jest.fn(async (_db: unknown, chatId: number) => [
    ...(mockMessages.get(chatId) ?? []),
  ]),
  getChatSettings: jest.fn(async () => ({ systemPrompt: 'Be helpful.' })),
  persistMessage: jest.fn(
    async (
      _db: unknown,
      message: { chatId: number; role: 'user' | 'assistant'; content: string }
    ) => {
      mockMessages.get(message.chatId)!.push({
        id: ++mockMessageId,
        timestamp: 0,
        ...message,
      });
      return mockMessageId;
    }
  ),
}));

const mockDeleteChat = jest.fn(async (chatId: number) => {
  mockMessages.delete(chatId);
});

jest.mock('../store/chatStore', () => ({
  useChatStore: { getState: () => ({ deleteChat: mockDeleteChat }) },
}));

const GOOD_ANSWERS: Record<string, string> = {
  'cześć': 'Cześć! W czym mogę Ci dzisiaj pomóc?',
  'Why do leaves change colour in autumn?':
    'Leaves change colour because the tree stops making chlorophyll, so the yellow and orange pigments show through.',
  'a dlaczego?':
    'Bo drzewo przestaje wytwarzać chlorofil, więc zielony kolor znika z liści.',
  'زمین سورج کے گرد کیوں گھومتی ہے؟':
    'زمین سورج کی کشش ثقل کی وجہ سے اس کے گرد گھومتی ہے۔',
};

const hindiList = [
  'हर दिन एक ही समय पर सोएं।',
  'सोने से पहले फ़ोन दूर रखें।',
  'कमरे को ठंडा और अंधेरा रखें।',
  'शाम को कैफ़ीन न लें।',
  'दिन में थोड़ी देर टहलें।',
  'रात का खाना हल्का रखें।',
  'सोने से पहले किताब पढ़ें।',
]
  .map((tip, index) => `${index + 1}. **सुझाव ${index + 1}** ${tip}`)
  .join('\n');

const table =
  '| Body | Diameter | Distance from Earth |\n|---|---|---|\n| Sun | 1.39 million km | 150 million km |';

const goodAnswer = (prompt: string): string => {
  if (prompt.startsWith('अच्छी')) return hindiList;
  if (prompt.startsWith('Make a markdown table')) return table;
  return GOOD_ANSWERS[prompt]!;
};

let mockAnswerFor: (prompt: string, attempt: number) => string = goodAnswer;
const mockAttempts = new Map<string, number>();
let mockBusyUntil = 0;
let mockInterrupted = false;
const mockBusyAtSend: boolean[] = [];
let mockTraceFinalFor: ((prompt: string, answer: string) => string) | null =
  null;
let mockHangOn: { prompt: string; attempt: number } | null = null;
let mockAfterAnswer: ((prompt: string) => void) | null = null;
let mockOnHang: (() => void) | null = null;
let mockSeed = 0;
const mockSeedsAtSend: number[] = [];

const mockModelBusy = () =>
  mockLlm.isGenerating || performance.now() < mockBusyUntil;

const mockTick = () => new Promise((resolve) => setTimeout(resolve, 5));

const mockModelFreedOrInterrupted = async (): Promise<boolean> => {
  while (mockModelBusy()) {
    if (mockInterrupted) return false;
    await mockTick();
  }
  return true;
};

const mockUntilInterrupted = async (): Promise<void> => {
  while (!mockInterrupted) await mockTick();
};

const mockLlm = {
  model: null as Model | null,
  isLoading: false,
  isGenerating: false,
  generationError: null as null | { chatId: number; message: string },
  activeChatId: null as number | null,
  loadModel: jest.fn(async (model: Model) => {
    mockLlm.model = model.modelName === 'Broken' ? null : model;
  }),
  runBenchmark: jest.fn(async () => ({
    totalTime: 1000,
    timeToFirstToken: 300,
    tokensPerSecond: 20,
    tokensGenerated: 20,
    peakMemory: GB,
  })),
  setActiveChatId: jest.fn(async (chatId: number | null) => {
    mockLlm.activeChatId = chatId;
  }),
  interrupt: jest.fn(() => {
    mockInterrupted = true;
    mockLlm.isGenerating = false;
    mockBusyUntil = 0;
  }),
  sendChatMessage: jest.fn(
    async (
      prompt: string,
      chatId: number,
      buildSources?: () => Promise<{ context: string[] }>,
      _settings?: unknown,
      _imagePath?: string,
      documentName?: string
    ) => {
      mockSourcesAtSend.push({
        context: (await buildSources?.())?.context ?? [],
        documentName,
      });
      mockLlm.generationError = null;
      mockBusyAtSend.push(mockModelBusy());
      mockSeedsAtSend.push(mockSeed);
      mockTemperaturesAtSend.push(mockTemperature);
      mockMemoriesAtSend.push(mockSettings.conversationMemory);
      mockInterrupted = false;
      const key = `${mockLlm.model?.modelName}:${prompt}`;
      const attempt = (mockAttempts.get(key) ?? 0) + 1;
      mockAttempts.set(key, attempt);
      if (!(await mockModelFreedOrInterrupted())) return true;
      if (mockHangOn?.prompt === prompt && mockHangOn.attempt === attempt) {
        mockLlm.isGenerating = true;
        mockOnHang?.();
        await mockUntilInterrupted();
        mockBusyUntil = performance.now() + 20;
        return true;
      }
      const answer = mockAnswerFor(prompt, attempt);
      const messages = mockMessages.get(chatId)!;
      const history = messages.length;
      messages.push(
        {
          id: ++mockMessageId,
          chatId,
          role: 'user',
          content: prompt,
          timestamp: 0,
        },
        {
          id: ++mockMessageId,
          chatId,
          role: 'assistant',
          content: answer,
          timestamp: 0,
          timeToFirstToken: 250,
          tokensPerSecond: 22,
        }
      );
      await recordAnswerTrace(
        {
          question: prompt,
          raw: answer,
          tidied: answer,
          retries: [],
          final: mockTraceFinalFor?.(prompt, answer) ?? answer,
          systemPromptChars: 900,
          chatId,
          promptMessages: history + 2,
        },
        { toFile: false }
      );
      mockDigests.set(chatId, `digest after ${mockMessageId}`);
      mockAfterAnswer?.(prompt);
      return true;
    }
  ),
};

let mockTemperature: number | undefined;
const mockTemperaturesAtSend: Array<number | undefined> = [];
const mockMemoriesAtSend: string[] = [];

jest.mock('../store/llmStore', () => ({
  useLLMStore: { getState: () => mockLlm },
  isModelBusy: () => mockModelBusy(),
  setGenerationSeed: (seed = 0) => {
    mockSeed = seed;
  },
  setGenerationTemperature: (temperature?: number) => {
    mockTemperature = temperature;
  },
}));

const mockSettings = {
  conversationMemory: 'medium',
  setConversationMemory: jest.fn((memory: string) => {
    mockSettings.conversationMemory = memory;
  }),
};

jest.mock('../store/settingsStore', () => ({
  useSettingsStore: { getState: () => mockSettings },
}));

const baseModel = (overrides: Partial<Model>): Model => ({
  id: 1,
  modelName: 'Model',
  source: 'built-in',
  isDownloaded: true,
  modelPath: 'https://example.com/model.pte',
  tokenizerPath: 'https://example.com/tokenizer.json',
  tokenizerConfigPath: 'https://example.com/tokenizer_config.json',
  ...overrides,
});

const mockModelState = {
  models: [] as Model[],
  downloadModel: jest.fn(async (model: Model) => {
    mockModelState.models = mockModelState.models.map((candidate) =>
      candidate.id === model.id
        ? { ...candidate, isDownloaded: true }
        : candidate
    );
  }),
};

jest.mock('../store/modelStore', () => ({
  useModelStore: { getState: () => mockModelState },
}));

const db = {} as Parameters<typeof runDevBenchmark>[0]['db'];

const userModel = baseModel({ id: 99, modelName: 'User model', modelSize: 1 });

beforeEach(() => {
  jest.clearAllMocks();
  mockRunReverbPhase.mockImplementation(async (chatModel: string | null) => ({
    status: 'ok',
    chatModel,
    quality: 'balanced',
    speed: 1,
    memoryMetric: null,
    texts: [],
  }));
  mockMessages.clear();
  mockDigests.clear();
  mockAttempts.clear();
  writtenFiles.clear();
  mockAnswerFor = goodAnswer;
  mockBusyUntil = 0;
  mockInterrupted = false;
  mockBusyAtSend.length = 0;
  mockHangOn = null;
  mockTraceFinalFor = null;
  mockAfterAnswer = null;
  mockOnHang = null;
  mockSeed = 0;
  mockSeedsAtSend.length = 0;
  mockTemperaturesAtSend.length = 0;
  mockMemoriesAtSend.length = 0;
  mockTemperature = undefined;
  mockSettings.conversationMemory = 'medium';
  mockSourcesAtSend.length = 0;
  mockSources.length = 0;
  runScenarios([BASE_CHAT_SCENARIO]);
  mockLlm.isGenerating = false;
  mockLlm.model = userModel;
  mockLlm.activeChatId = 7;
  useDevBenchmarkStore.setState({ status: 'idle', run: null, queue: [] });
});

describe('retryTimeoutMs', () => {
  it('gives a retry a minute at most', () => {
    expect(retryTimeoutMs(BASE_CHAT_SCENARIO)).toBe(60_000);
  });

  it('never gives a retry more than the scenario allows a turn', () => {
    expect(
      retryTimeoutMs({ ...BASE_CHAT_SCENARIO, turnTimeoutMs: 40_000 })
    ).toBe(40_000);
  });
});

describe('runDevBenchmark', () => {
  it('runs the base chat on every model, saves the run and cleans up', async () => {
    mockModelState.models = [
      baseModel({ id: 2, modelName: 'Bigger', modelSize: 1.5 }),
      baseModel({ id: 1, modelName: 'Small', modelSize: 0.5 }),
    ];

    await runDevBenchmark({ db, mode: 'full' });

    const { run, status } = useDevBenchmarkStore.getState();
    expect(status).toBe('finished');
    expect(run?.models.map((model) => model.modelName)).toEqual([
      'Small',
      'Bigger',
    ]);
    for (const model of run!.models) {
      expect(model.verdict).toBe('pass');
      expect(model.speed).toEqual({
        tokPerS: 20,
        ttftMs: 300,
        peakMemoryBytes: GB,
      });
      expect(model.scenarios[0]!.turns).toHaveLength(6);
    }
    const firstTurn = run!.models[0]!.scenarios[0]!.turns[0]!;
    expect(firstTurn.attempts[0]).toMatchObject({
      final: 'Cześć! W czym mogę Ci dzisiaj pomóc?',
      systemChars: 900,
      promptMessages: 2,
      timings: { ttftMs: 250, tokPerS: 22 },
    });
    expect(run!.finishedAt).toBeDefined();
    expect(run!.status).toBe('finished');
    expect(mockDeleteChat).toHaveBeenCalledTimes(2);
    expect(mockMessages.size).toBe(0);
    expect([...writtenFiles.keys()][0]).toContain('/dev-benchmark/');
    expect(mockLlm.model).toBe(userModel);
    expect(mockLlm.setActiveChatId).toHaveBeenLastCalledWith(7);
    const keepAwake = jest.requireMock('expo-keep-awake');
    expect(keepAwake.activateKeepAwakeAsync).toHaveBeenCalledWith(
      'dev-benchmark'
    );
    expect(keepAwake.deactivateKeepAwake).toHaveBeenCalledWith('dev-benchmark');
  });

  it('runs the Reverb phase after the last model with that chat model still loaded', async () => {
    mockModelState.models = [
      baseModel({ id: 2, modelName: 'Bigger', modelSize: 1.5 }),
      baseModel({ id: 1, modelName: 'Small', modelSize: 0.5 }),
    ];
    let loadedDuringPhase: string | undefined;
    mockRunReverbPhase.mockImplementation(async (chatModel: string | null) => {
      loadedDuringPhase = mockLlm.model?.modelName;
      return { status: 'ok', chatModel, texts: [] };
    });

    await runDevBenchmark({ db, mode: 'full' });

    const { run } = useDevBenchmarkStore.getState();
    expect(mockRunReverbPhase).toHaveBeenCalledWith('Bigger');
    expect(loadedDuringPhase).toBe('Bigger');
    expect(run?.reverb).toMatchObject({ status: 'ok', chatModel: 'Bigger' });
    expect(run?.schemaVersion).toBe(2);
    expect(run?.status).toBe('finished');
    expect(mockLlm.model).toBe(userModel);
  });

  it('keeps the run finished when the Reverb phase reports an error', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    mockRunReverbPhase.mockResolvedValue({
      status: 'error',
      error: 'Error: load failed',
      chatModel: 'Small',
      texts: [],
    });

    await runDevBenchmark({ db, mode: 'full' });

    const { run } = useDevBenchmarkStore.getState();
    expect(run?.status).toBe('finished');
    expect(run?.reverb?.status).toBe('error');
    expect(run?.models[0]?.verdict).toBe('pass');
  });

  it('skips the Reverb phase in a quick run', async () => {
    const quick = baseModel({ id: 1, modelName: 'Small' });
    mockModelState.models = [quick];

    await runDevBenchmark({ db, mode: 'quick', quickModel: quick });

    expect(mockRunReverbPhase).not.toHaveBeenCalled();
    expect(useDevBenchmarkStore.getState().run?.reverb).toBeUndefined();
  });

  it('retries a failed turn once on a clean history and turns it yellow when it passes', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    mockAnswerFor = (prompt, attempt) =>
      prompt === 'a dlaczego?' && attempt === 1
        ? 'Because the tree stops making chlorophyll and the green fades'
        : goodAnswer(prompt);

    await runDevBenchmark({ db, mode: 'full' });

    const turn =
      useDevBenchmarkStore.getState().run!.models[0]!.scenarios[0]!.turns[2]!;
    expect(turn.verdict).toBe('warn');
    expect(turn.attempts).toHaveLength(2);
    expect(turn.attempts[0]!.findings.map((item) => item.check)).toContain(
      'cut-off'
    );
    expect(turn.attempts[1]!.promptMessages).toBe(6);
    const chatRepository = jest.requireMock('../database/chatRepository');
    expect(chatRepository.deleteMessagesAfter).toHaveBeenCalledTimes(1);
  });

  it('judges the text stored in the chat, not the trace taken before the question prefix was stripped', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    mockTraceFinalFor = (prompt, answer) => `${prompt} ${answer}`;

    await runDevBenchmark({ db, mode: 'full' });

    const turns =
      useDevBenchmarkStore.getState().run!.models[0]!.scenarios[0]!.turns;
    const second = turns[1]!.attempts[0]!;
    expect(second.final).toBe(
      GOOD_ANSWERS['Why do leaves change colour in autumn?']
    );
    expect(second.traceFinal).toBe(
      `Why do leaves change colour in autumn? ${second.final}`
    );
    expect(turns.every((turn) => turn.verdict === 'pass')).toBe(true);
  });

  it('shows no answer for a turn that stored none', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    mockHangOn = { prompt: 'a dlaczego?', attempt: 1 };
    const replaced = jest.replaceProperty(
      BASE_CHAT_SCENARIO,
      'turnTimeoutMs',
      50
    );

    await runDevBenchmark({ db, mode: 'full' });
    replaced.restore();

    const first =
      useDevBenchmarkStore.getState().run!.models[0]!.scenarios[0]!.turns[2]!
        .attempts[0]!;
    expect(first.final).toBe('');
    expect(first.traceFinal).toBe('');
  });

  it('keeps a turn red when its retry fails as well', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    mockAnswerFor = (prompt) =>
      prompt.startsWith('अच्छी')
        ? '1. **नींद** समय पर सोएं।'
        : goodAnswer(prompt);

    await runDevBenchmark({ db, mode: 'full' });

    const model = useDevBenchmarkStore.getState().run!.models[0]!;
    expect(model.scenarios[0]!.turns[3]!.verdict).toBe('fail');
    expect(model.scenarios[0]!.verdict).toBe('fail');
    expect(model.verdict).toBe('fail');
  });

  it('marks a model that does not load red and moves on', async () => {
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Broken', modelSize: 0.5 }),
      baseModel({ id: 2, modelName: 'Small', modelSize: 1 }),
    ];

    await runDevBenchmark({ db, mode: 'full' });

    const [broken, small] = useDevBenchmarkStore.getState().run!.models;
    expect(broken).toMatchObject({
      verdict: 'fail',
      loadError: 'the model did not load',
      scenarios: [],
    });
    expect(broken!.loadMs).toBeUndefined();
    expect(small!.verdict).toBe('pass');
  });

  it('downloads a missing model that fits and skips one that does not', async () => {
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Ready', modelSize: 0.5 }),
      baseModel({
        id: 2,
        modelName: 'Missing',
        modelSize: 1,
        isDownloaded: false,
      }),
      baseModel({
        id: 3,
        modelName: 'Too big',
        modelSize: 2,
        isDownloaded: false,
      }),
    ];

    await runDevBenchmark({ db, mode: 'full' });

    const { run, queue } = useDevBenchmarkStore.getState();
    const byName = Object.fromEntries(
      run!.models.map((model) => [model.modelName, model])
    );
    expect(mockModelState.downloadModel).toHaveBeenCalledTimes(1);
    expect(byName.Missing!.verdict).toBe('pass');
    expect(byName['Too big']).toMatchObject({
      verdict: 'warn',
      skippedReason: 'needs 3.2 GB free, 3.0 GB left',
    });
    expect(queue.map((entry) => entry.state)).toEqual([
      'tested',
      'tested',
      'skipped',
    ]);
  });

  it('skips missing models when the device is offline', async () => {
    jest
      .requireMock('../utils/network')
      .isDeviceOnline.mockResolvedValueOnce(false);
    mockModelState.models = [
      baseModel({
        id: 2,
        modelName: 'Missing',
        modelSize: 1,
        isDownloaded: false,
      }),
    ];

    await runDevBenchmark({ db, mode: 'full' });

    expect(useDevBenchmarkStore.getState().run!.models[0]).toMatchObject({
      skippedReason: 'not downloaded and the device is offline',
    });
  });

  it('tests only the chosen model in quick mode, without downloads', async () => {
    const chosen = baseModel({ id: 5, modelName: 'Chosen' });
    mockModelState.models = [
      chosen,
      baseModel({ id: 6, modelName: 'Other', isDownloaded: false }),
    ];

    await runDevBenchmark({ db, mode: 'quick', quickModel: chosen });

    expect(
      useDevBenchmarkStore.getState().run!.models.map((m) => m.modelName)
    ).toEqual(['Chosen']);
    expect(mockModelState.downloadModel).not.toHaveBeenCalled();
  });

  it('stops after the turn in flight and leaves the run unfinished', async () => {
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Small', modelSize: 0.5 }),
      baseModel({ id: 2, modelName: 'Bigger', modelSize: 1 }),
    ];
    mockAnswerFor = (prompt) => {
      if (prompt === 'a dlaczego?') stopDevBenchmark();
      return goodAnswer(prompt);
    };

    await runDevBenchmark({ db, mode: 'full' });

    const { run, status } = useDevBenchmarkStore.getState();
    expect(status).toBe('finished');
    expect(run!.finishedAt).toBeUndefined();
    expect(run!.status).toBe('stopped');
    expect(run!.models[0]!.verdict).toBe('warn');
    expect(run!.models).toHaveLength(1);
    expect(run!.models[0]!.scenarios[0]!.turns).toHaveLength(3);
    expect(mockLlm.interrupt).toHaveBeenCalled();
    expect(mockDeleteChat).toHaveBeenCalledTimes(1);
  });

  it('keeps every finished turn of the model being tested when stopped and drops the turn the stop cut', async () => {
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Small', modelSize: 0.5 }),
      baseModel({ id: 2, modelName: 'Bigger', modelSize: 1 }),
    ];
    mockHangOn = { prompt: 'a dlaczego?', attempt: 1 };
    mockOnHang = stopDevBenchmark;

    await runDevBenchmark({ db, mode: 'full' });

    const { run } = useDevBenchmarkStore.getState();
    expect(run!.status).toBe('stopped');
    expect(run!.models).toHaveLength(1);
    expect(
      run!.models[0]!.scenarios[0]!.turns.map((turn) => turn.index)
    ).toEqual([0, 1]);
    const saved = JSON.parse(
      writtenFiles.get(useDevBenchmarkStore.getState().reportPath!)!
    );
    expect(saved.models[0].scenarios[0].turns).toHaveLength(2);
  });

  it('resumes the stopped model from its first unfinished turn without repeating the finished ones', async () => {
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Small', modelSize: 0.5 }),
      baseModel({ id: 2, modelName: 'Bigger', modelSize: 1 }),
    ];
    mockHangOn = { prompt: 'a dlaczego?', attempt: 1 };
    mockOnHang = stopDevBenchmark;
    await runDevBenchmark({ db, mode: 'full' });
    mockHangOn = null;
    mockOnHang = null;
    mockAttempts.clear();
    mockLlm.sendChatMessage.mockClear();
    mockLlm.runBenchmark.mockClear();
    await refreshResumableReport();
    const { resumable } = useDevBenchmarkStore.getState();
    expect(resumable!.run.models).toHaveLength(1);

    await runDevBenchmark({ db, mode: 'full', resume: resumable! });

    const { run } = useDevBenchmarkStore.getState();
    expect(run!.status).toBe('finished');
    expect(run!.models.map((model) => model.modelName)).toEqual([
      'Small',
      'Bigger',
    ]);
    const small = run!.models[0]!.scenarios[0]!.turns;
    expect(small.map((turn) => turn.index)).toEqual([0, 1, 2, 3, 4, 5]);
    const promptsSentToSmall = mockLlm.sendChatMessage.mock.calls
      .map(([prompt]) => prompt)
      .filter((prompt) => prompt === 'cześć');
    expect(promptsSentToSmall).toHaveLength(1);
    expect(mockLlm.runBenchmark).toHaveBeenCalledTimes(1);
  });

  it('records a generation error and gives the turn its retry', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    mockLlm.sendChatMessage.mockImplementationOnce(async (_prompt, chatId) => {
      mockLlm.generationError = {
        chatId,
        message: 'Failed to generate a response.',
      };
      return true;
    });

    await runDevBenchmark({ db, mode: 'full' });

    const greeting =
      useDevBenchmarkStore.getState().run!.models[0]!.scenarios[0]!.turns[0]!;
    expect(greeting.attempts[0]!.generationError).toBe(
      'Failed to generate a response.'
    );
    expect(greeting.attempts[1]!.generationError).toBeNull();
    expect(greeting.verdict).toBe('warn');
  });

  it('writes the running status to the report while the run is going', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    const statuses: string[] = [];
    mockAfterAnswer = (prompt) => {
      if (prompt !== 'a dlaczego?') return;
      const saved = [...writtenFiles.values()].map((text) => JSON.parse(text));
      statuses.push(saved[0].status);
    };

    await runDevBenchmark({ db, mode: 'full' });

    expect(statuses).toEqual(['running']);
  });

  it('resumes an unfinished full run from the first untested model, in the same report', async () => {
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Small', modelSize: 0.5 }),
      baseModel({ id: 2, modelName: 'Bigger', modelSize: 1 }),
    ];
    mockAnswerFor = (prompt) => {
      if (prompt === 'a dlaczego?') stopDevBenchmark();
      return goodAnswer(prompt);
    };
    await runDevBenchmark({ db, mode: 'full' });
    mockAnswerFor = goodAnswer;
    mockLlm.loadModel.mockClear();
    await refreshResumableReport();
    const { resumable } = useDevBenchmarkStore.getState();
    expect(resumable?.run.status).toBe('stopped');

    await runDevBenchmark({ db, mode: 'full', resume: resumable! });

    const { run, reportPath } = useDevBenchmarkStore.getState();
    expect(run!.status).toBe('finished');
    expect(run!.models.map((model) => model.modelName)).toEqual([
      'Small',
      'Bigger',
    ]);
    expect(run!.models.every((model) => model.verdict === 'pass')).toBe(true);
    expect(reportPath).toBe(resumable!.path);
    expect(JSON.parse(writtenFiles.get(resumable!.path)!).models).toHaveLength(
      2
    );
  });

  it('pauses in the middle of the second of three models and resumes with the rest of the queue', async () => {
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Small', modelSize: 0.5 }),
      baseModel({ id: 2, modelName: 'Middle', modelSize: 1 }),
      baseModel({ id: 3, modelName: 'Large', modelSize: 1.5 }),
    ];
    mockAnswerFor = (prompt) => {
      if (prompt === 'a dlaczego?' && mockLlm.model?.modelName === 'Middle')
        stopDevBenchmark();
      return goodAnswer(prompt);
    };
    await runDevBenchmark({ db, mode: 'full' });
    await refreshResumableReport();
    const paused = useDevBenchmarkStore.getState();
    expect(paused.run!.status).toBe('stopped');
    expect(paused.run!.models.map((item) => item.modelName)).toEqual([
      'Small',
      'Middle',
    ]);

    mockAnswerFor = goodAnswer;
    mockLlm.loadModel.mockClear();
    await runDevBenchmark({ db, mode: 'full', resume: paused.resumable! });

    const { run } = useDevBenchmarkStore.getState();
    expect(run!.status).toBe('finished');
    expect(run!.models.map((item) => item.modelName)).toEqual([
      'Small',
      'Middle',
      'Large',
    ]);
    expect(
      mockLlm.loadModel.mock.calls.map(([loaded]) => loaded.modelName)
    ).toEqual(['Middle', 'Large', 'User model']);
  });

  it('plans a paused run from the models this device can run when the report has no planned count', async () => {
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Small', modelSize: 0.5 }),
      baseModel({ id: 2, modelName: 'Middle', modelSize: 1 }),
      baseModel({ id: 3, modelName: 'Large', modelSize: 1.5 }),
    ];
    mockAnswerFor = (prompt) => {
      if (prompt === 'a dlaczego?' && mockLlm.model?.modelName === 'Small') {
        stopDevBenchmark();
      }
      return goodAnswer(prompt);
    };
    await runDevBenchmark({ db, mode: 'full' });
    const { reportPath } = useDevBenchmarkStore.getState();
    const saved = JSON.parse(writtenFiles.get(reportPath!)!);
    delete saved.plannedModels;
    writtenFiles.set(reportPath!, JSON.stringify(saved));
    useDevBenchmarkStore.setState({ run: null });

    await refreshResumableReport();

    const { run } = useDevBenchmarkStore.getState();
    expect(run!.models).toHaveLength(1);
    expect(run!.plannedModels).toBe(3);
  });

  it('discards a paused run and deletes its report', async () => {
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Small', modelSize: 0.5 }),
    ];
    mockAnswerFor = (prompt) => {
      if (prompt === 'a dlaczego?') stopDevBenchmark();
      return goodAnswer(prompt);
    };
    await runDevBenchmark({ db, mode: 'full' });
    const { reportPath } = useDevBenchmarkStore.getState();

    await discardPausedRun();

    const after = useDevBenchmarkStore.getState();
    expect(after.run).toBeNull();
    expect(after.reportPath).toBeNull();
    expect(unlink).toHaveBeenCalledWith(reportPath);
  });

  it('keeps the models a resumed run already tested and does not load them again', async () => {
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Small', modelSize: 0.5 }),
      baseModel({ id: 2, modelName: 'Bigger', modelSize: 1 }),
    ];
    await runDevBenchmark({ db, mode: 'full' });
    const finished = useDevBenchmarkStore.getState().run!;
    const unfinished = {
      ...finished,
      status: 'interrupted' as const,
      finishedAt: undefined,
      models: [
        finished.models[0]!,
        {
          ...finished.models[1]!,
          scenarios: [
            {
              ...finished.models[1]!.scenarios[0]!,
              turns: finished.models[1]!.scenarios[0]!.turns.slice(0, 3),
            },
          ],
        },
      ],
    };
    mockLlm.loadModel.mockClear();

    await runDevBenchmark({
      db,
      mode: 'full',
      resume: { path: '/reports/old.json', run: unfinished },
    });

    expect(
      mockLlm.loadModel.mock.calls.map(([model]) => model.modelName)
    ).toEqual(['Bigger', 'User model']);
    expect(
      useDevBenchmarkStore.getState().run!.models[1]!.scenarios[0]!.turns
    ).toHaveLength(6);
  });

  describe('with a turn limit of 50 ms', () => {
    let restoreTurnTimeout = () => {};

    beforeEach(() => {
      const replaced = jest.replaceProperty(
        BASE_CHAT_SCENARIO,
        'turnTimeoutMs',
        50
      );
      restoreTurnTimeout = () => replaced.restore();
    });

    afterEach(() => restoreTurnTimeout());

    it('lets a timed-out turn wind down before it sends the next one', async () => {
      mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
      mockHangOn = { prompt: 'a dlaczego?', attempt: 1 };

      await runDevBenchmark({ db, mode: 'full' });

      const turns =
        useDevBenchmarkStore.getState().run!.models[0]!.scenarios[0]!.turns;
      const timedOut = turns[2]!;
      expect(timedOut.attempts[0]!.findings.map((item) => item.check)).toEqual(
        expect.arrayContaining(['no-answer', 'turn-timeout'])
      );
      expect(timedOut.attempts[1]!.final).toBe(GOOD_ANSWERS['a dlaczego?']);
      expect(turns[3]!.attempts).toHaveLength(1);
      expect(turns[3]!.verdict).toBe('pass');
      expect(mockBusyAtSend).not.toContain(true);
    });

    it('waits out the digest the previous turn left running before the next turn', async () => {
      mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
      mockAfterAnswer = (prompt) => {
        if (prompt.startsWith('अच्छी')) mockBusyUntil = performance.now() + 500;
      };

      await runDevBenchmark({ db, mode: 'full' });

      const tableTurn =
        useDevBenchmarkStore.getState().run!.models[0]!.scenarios[0]!.turns[4]!;
      expect(tableTurn.verdict).toBe('pass');
      expect(tableTurn.attempts).toHaveLength(1);
      expect(tableTurn.attempts[0]).toMatchObject({
        systemChars: 900,
        promptMessages: 10,
      });
      expect(mockBusyAtSend).not.toContain(true);
    });
  });

  it('samples every turn with the benchmark seed and a retry with a seed of its own, then hands sampling back to the clock', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    mockAnswerFor = (prompt, attempt) =>
      prompt === 'a dlaczego?' && attempt === 1 ? '' : goodAnswer(prompt);

    await runDevBenchmark({ db, mode: 'full' });

    expect(mockSeedsAtSend).toEqual([
      DEV_BENCHMARK_SEED,
      DEV_BENCHMARK_SEED,
      DEV_BENCHMARK_SEED,
      DEV_BENCHMARK_SEED + 1,
      DEV_BENCHMARK_SEED,
      DEV_BENCHMARK_SEED,
      DEV_BENCHMARK_SEED,
    ]);
    expect(useDevBenchmarkStore.getState().run!.seed).toBe(DEV_BENCHMARK_SEED);
    expect(mockSeed).toBe(0);
  });

  it('runs with the seed it is given, so one build can be measured on several seeds', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    mockAnswerFor = (prompt, attempt) =>
      prompt === 'a dlaczego?' && attempt === 1 ? '' : goodAnswer(prompt);

    await runDevBenchmark({ db, mode: 'full', seed: 2016 });

    expect(mockSeedsAtSend).toEqual([2016, 2016, 2016, 2017, 2016, 2016, 2016]);
    expect(useDevBenchmarkStore.getState().run!.seed).toBe(2016);
  });

  it('downloads the search model before the first model and records that it is ready', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    const order: string[] = [];
    const prepareEmbeddingModel = jest.fn(async () => {
      order.push('search model');
      return true;
    });
    mockLlm.loadModel.mockImplementationOnce(async (model: Model) => {
      order.push(model.modelName);
      mockLlm.model = model;
    });

    await runDevBenchmark({ db, mode: 'full', prepareEmbeddingModel });

    expect(order.slice(0, 2)).toEqual(['search model', 'Small']);
    expect(useDevBenchmarkStore.getState().run!.embeddingModel).toBe('ready');
  });

  it('still runs the models when the search model cannot be had, and says so in the report', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];

    await runDevBenchmark({
      db,
      mode: 'full',
      prepareEmbeddingModel: async () => false,
    });

    const { run } = useDevBenchmarkStore.getState();
    expect(run!.embeddingModel).toBe('unavailable');
    expect(run!.models[0]!.verdict).toBe('pass');
  });

  it('lets the conversation digest of a turn land before it sends the next turn', async () => {
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    let digestBeforeTurn: string | undefined;
    let digestLanded = false;
    let sentBeforeDigestLanded = false;
    mockAfterAnswer = (prompt) => {
      if (prompt === 'cześć') digestBeforeTurn = mockDigests.get(mockChatId);
      if (prompt === 'Why do leaves change colour in autumn?') {
        const chatId = mockChatId;
        const fresh = mockDigests.get(chatId)!;
        mockDigests.set(chatId, digestBeforeTurn!);
        setTimeout(() => {
          mockDigests.set(chatId, fresh);
          digestLanded = true;
        }, 60);
      }
      if (prompt === 'a dlaczego?') sentBeforeDigestLanded = !digestLanded;
    };

    await runDevBenchmark({ db, mode: 'full' });

    expect(sentBeforeDigestLanded).toBe(false);
  });

  it('reads the scenario document, attaches it to the first turn, retrieves from it on every turn and removes it afterwards', async () => {
    runScenarios([DOCUMENT_SCENARIO]);
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    mockAnswerFor = (prompt) =>
      ({
        [DOCUMENT_SCENARIO.turns[0]!.prompt]:
          'The project codename is Blue Heron.',
        [DOCUMENT_SCENARIO.turns[1]!.prompt]: 'New shelving gets 6,200 euros.',
        [DOCUMENT_SCENARIO.turns[2]!.prompt]:
          'Kierowniczką projektu jest Marta Wilk, a czytelnia wraca 21 kwietnia.',
        [DOCUMENT_SCENARIO.turns[3]!.prompt]:
          'Books can be returned at the post office on Mill Street.',
      })[prompt] ?? 'I do not know.';
    const vectorStore = {
      delete: jest.fn(async () => undefined),
      db: {},
    };

    await runDevBenchmark({
      db,
      mode: 'full',
      vectorStore: vectorStore as never,
    });

    const { run } = useDevBenchmarkStore.getState();
    const scenario = run!.models[0]!.scenarios[0]!;
    expect(scenario.verdict).toBe('pass');
    expect(mockSourceStore.addSource).toHaveBeenCalledWith(
      expect.objectContaining({ name: DOCUMENT_SCENARIO.document!.name }),
      expect.any(String),
      vectorStore,
      null,
      undefined,
      undefined,
      DOCUMENT_SCENARIO.document!.text
    );
    expect(mockSourcesAtSend.map((send) => send.documentName)).toEqual([
      DOCUMENT_SCENARIO.document!.name,
      undefined,
      undefined,
      undefined,
    ]);
    expect(
      mockBuildMessageSources.mock.calls.map((call) => {
        const params = (
          call as unknown as [
            { attachmentSourceIds: number[]; enabledSources: number[] },
          ]
        )[0];
        return [params.attachmentSourceIds, params.enabledSources];
      })
    ).toEqual([
      [[DOCUMENT_SOURCE_ID], []],
      [[], [DOCUMENT_SOURCE_ID]],
      [[], [DOCUMENT_SOURCE_ID]],
      [[], [DOCUMENT_SOURCE_ID]],
    ]);
    expect(mockBuildMessageSources.mock.calls[0]).toEqual([
      expect.objectContaining({
        sourceTokenBudget: expect.any(Number),
        extraChunks: expect.objectContaining({ count: expect.any(Number) }),
        passWholeDocument: expect.any(Boolean),
      }),
    ]);
    expect(mockSourcesAtSend[0]!.context).toEqual([
      'The project codename is Blue Heron.',
    ]);
    expect(vectorStore.delete).toHaveBeenCalled();
    expect(mockSources).toHaveLength(0);
  });

  it('fails the document scenario without sending when the document cannot be read', async () => {
    runScenarios([DOCUMENT_SCENARIO]);
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    mockSourceStore.addSource.mockResolvedValueOnce({
      success: false,
    } as never);

    await runDevBenchmark({
      db,
      mode: 'full',
      vectorStore: { delete: jest.fn(), db: {} } as never,
    });

    const scenario =
      useDevBenchmarkStore.getState().run!.models[0]!.scenarios[0]!;
    expect(scenario.verdict).toBe('fail');
    expect(scenario.error).toBe('the scenario document could not be read');
    expect(mockLlm.sendChatMessage).not.toHaveBeenCalled();
  });

  it('ignores a second start while a run is going', async () => {
    useDevBenchmarkStore.setState({ status: 'running' });

    await runDevBenchmark({ db, mode: 'full' });

    expect(mockLlm.loadModel).not.toHaveBeenCalled();
  });

  describe('in wide mode', () => {
    const WEB_PROBE: Scenario = {
      id: 'web-topic-switch',
      title: 'Web probe',
      turnTimeoutMs: 90_000,
      web: true,
      turns: [
        { prompt: 'cześć', language: 'pl', greeting: true },
        { prompt: 'a dlaczego?', language: 'pl' },
      ],
    };

    const wideModel = () => {
      mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
      rememberModelContextCapacity(1, 8192);
      runScenarios([BASE_CHAT_SCENARIO, WEB_PROBE]);
    };

    it('runs the base set once, then the context and temperature passes with their own variant ids', async () => {
      wideModel();

      await runDevBenchmark({ db, mode: 'wide' });

      const { run } = useDevBenchmarkStore.getState();
      const model = run!.models[0]!;
      expect(run!.mode).toBe('wide');
      expect(run!.status).toBe('finished');
      expect(model.scenarios.map((item) => item.scenarioId)).toEqual([
        'base-chat',
        'web-topic-switch',
      ]);
      expect(model.scenarios.every((item) => item.variant === undefined)).toBe(
        true
      );
      expect(
        model.variantScenarios!.map(
          (item) => `${item.variant}:${item.scenarioId}`
        )
      ).toEqual([
        'ctx:low:web-topic-switch',
        'ctx:high:web-topic-switch',
        'ctx:max:web-topic-switch',
        'temp:low:web-topic-switch',
        'temp:low:base-chat',
        'temp:high:web-topic-switch',
        'temp:high:base-chat',
      ]);
      expect(model.variantTurnsPlanned).toBe(3 * 2 + 2 * 8);
      expect(run!.score!.parts.turnsJudged).toBe(8);
    });

    it('applies each variant setting while it runs and gives the user setting back', async () => {
      wideModel();

      await runDevBenchmark({ db, mode: 'wide' });

      const sent = mockLlm.sendChatMessage.mock.calls.map(
        ([prompt], index) => ({
          prompt,
          memory: mockMemoriesAtSend[index],
          temperature: mockTemperaturesAtSend[index],
        })
      );
      const baseTurns = sent.slice(0, 8);
      expect(baseTurns.every((turn) => turn.memory === 'auto')).toBe(true);
      expect(baseTurns.every((turn) => turn.temperature === undefined)).toBe(
        true
      );
      expect(sent.slice(8, 10).map((turn) => turn.memory)).toEqual([
        'low',
        'low',
      ]);
      const memories = [...new Set(sent.map((turn) => turn.memory))];
      expect(memories).toEqual(['auto', 'low', 'medium', 'high']);
      const temperatures = [...new Set(sent.map((turn) => turn.temperature))];
      expect(temperatures).toEqual([undefined, 0.01, 1.2]);
      expect(mockSettings.conversationMemory).toBe('medium');
      expect(mockTemperature).toBeUndefined();
    });

    it('gives the settings back when the run is stopped inside a variant', async () => {
      wideModel();
      let sends = 0;
      mockAnswerFor = (prompt) => {
        sends += 1;
        if (sends === 10) stopDevBenchmark();
        return goodAnswer(prompt);
      };

      await runDevBenchmark({ db, mode: 'wide' });

      const { run } = useDevBenchmarkStore.getState();
      expect(run!.status).toBe('stopped');
      expect(mockSettings.conversationMemory).toBe('medium');
      expect(mockTemperature).toBeUndefined();
      expect(run!.models[0]!.variantScenarios!.length).toBeGreaterThan(0);
    });

    it('resumes inside the variants without running a finished variant turn again', async () => {
      wideModel();
      let sends = 0;
      mockAnswerFor = (prompt) => {
        sends += 1;
        if (sends === 10) stopDevBenchmark();
        return goodAnswer(prompt);
      };
      await runDevBenchmark({ db, mode: 'wide' });
      mockAnswerFor = goodAnswer;
      await refreshResumableReport();
      const { resumable } = useDevBenchmarkStore.getState();
      const finishedBefore = resumable!.run.models[0]!.variantScenarios!.reduce(
        (total, item) => total + item.turns.length,
        0
      );
      mockLlm.sendChatMessage.mockClear();

      await runDevBenchmark({ db, mode: 'full', resume: resumable! });

      const { run } = useDevBenchmarkStore.getState();
      expect(run!.mode).toBe('wide');
      expect(run!.status).toBe('finished');
      const done = run!.models[0]!.variantScenarios!.reduce(
        (total, item) => total + item.turns.length,
        0
      );
      expect(done).toBe(22);
      expect(mockLlm.sendChatMessage).toHaveBeenCalledTimes(
        22 - finishedBefore
      );
    });
  });
});
