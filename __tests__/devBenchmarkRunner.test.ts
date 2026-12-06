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
import { isModelTested } from '../utils/devBenchmark/report';
import { webSearchOverride } from '../utils/web/searchOverride';
import {
  standardScore,
  suiteAccuracies,
} from '../utils/devBenchmark/standard/results';
import { unlink, writtenFiles } from '../__mocks__/react-native-fs';

jest.mock('../utils/devBenchmark/scenarios', () => {
  const actual = jest.requireActual('../utils/devBenchmark/scenarios');
  return {
    ...actual,
    DEV_BENCHMARK_SCENARIOS: [actual.BASE_CHAT_SCENARIO],
  };
});

jest.mock('../utils/devBenchmark/standard/suites', () => {
  const actual = jest.requireActual('../utils/devBenchmark/standard/suites');
  const suites: unknown[] = [];
  const scenarios: Array<{ id: string; turns: unknown[] }> = [];
  return {
    ...actual,
    STANDARD_SUITES: suites,
    STANDARD_SCENARIOS: scenarios,
    standardTurnsPerModel: () =>
      scenarios.reduce((total, scenario) => total + scenario.turns.length, 0),
    standardSuiteOfScenario: (id: string) =>
      (suites as Array<{ scenarioId: string }>).find(
        (suite) => suite.scenarioId === id
      ),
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
    getDeviceId: () => 'tokay',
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
    'زمین سورج کی کشش ثقل کی وجہ سے اس کے گرد گھومتی ہے، اور اپنی رفتار کی وجہ سے سیدھا نہیں جاتی بلکہ مدار میں رہتی ہے۔',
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
      mockSearchProvidersAtSend.push(
        jest.requireActual('../utils/web/searchOverride').webSearchOverride()
          ?.id ?? null
      );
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
const mockSearchProvidersAtSend: Array<string | null> = [];

let mockFootprintBytes: number | null = null;
const mockUnload = jest.fn(async () => {
  if (mockFootprintBytes !== null) mockFootprintBytes = 100;
});

jest.mock('../modules/memory-probe', () => ({
  ...jest.requireActual('../modules/memory-probe'),
  getMemoryFootprintBytes: () => mockFootprintBytes,
}));

jest.mock('../store/llmStore', () => ({
  useLLMStore: { getState: () => mockLlm },
  unloadLLMWhenIdle: () => mockUnload(),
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
  mockSearchProvidersAtSend.length = 0;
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
    expect(run?.schemaVersion).toBe(3);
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
      version: 1,
      title: 'Web probe',
      turnTimeoutMs: 90_000,
      web: true,
      turns: [
        { id: 'test.turn', prompt: 'cześć', language: 'pl', greeting: true },
        { id: 'test.turn', prompt: 'a dlaczego?', language: 'pl' },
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
      expect(run!.score!.parts.turnsJudged).toBe(5);
      expect(run!.score!.parts.smokeTurns).toBe(3);
    });

    it('serves recorded search results to the web scenarios and live search to none by default', async () => {
      wideModel();

      await runDevBenchmark({ db, mode: 'wide' });

      const webTurns = mockSearchProvidersAtSend.slice(6, 8);
      expect(webTurns).toEqual(['fixture', 'fixture']);
      expect(mockSearchProvidersAtSend.slice(0, 6)).toEqual(
        Array(6).fill(null)
      );
      expect(webSearchOverride()).toBeNull();
    });

    it('leaves the live provider in place when the run asks for live web', async () => {
      wideModel();

      await runDevBenchmark({ db, mode: 'wide', webSource: 'live' });

      expect(mockSearchProvidersAtSend.every((id) => id === null)).toBe(true);
      expect(useDevBenchmarkStore.getState().run?.webSource).toBe('live');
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

describe('runDevBenchmark in standard mode', () => {
  const probeSuite = (id: string, title: string, turns: Scenario['turns']) => ({
    id,
    scenarioId: `std-${id}`,
    title,
    category: 'math',
    chance: 0,
    estimatedTurnMs: 1,
    scenario: {
      id: `std-${id}`,
      version: 1,
      title,
      turnTimeoutMs: 60_000,
      suite: id,
      isolatedTurns: true,
      turns,
    },
  });

  const useStandardSuites = () => {
    const mocked = jest.requireMock('../utils/devBenchmark/standard/suites');
    const suites = [
      probeSuite('gsm8k', 'Math probe', [
        {
          id: 'test.turn',
          prompt: 'What is 9 plus 9?',
          language: 'en',
          standard: { kind: 'number', item: 'probe-1', answer: 18 },
        },
        {
          id: 'test.turn',
          prompt: 'What is 6 times 7?',
          language: 'en',
          standard: { kind: 'number', item: 'probe-2', answer: 42 },
        },
      ]),
      probeSuite('needle', 'Needle probe', [
        {
          id: 'test.turn',
          prompt: 'Short haystack. Which colour?',
          language: 'en',
          promptTokens: 100,
          standard: { kind: 'text', item: 'probe-3', answer: 'blue' },
        },
        {
          id: 'test.turn',
          prompt: 'Huge haystack. Which colour?',
          language: 'en',
          promptTokens: 999_999,
          standard: { kind: 'text', item: 'probe-4', answer: 'blue' },
        },
      ]),
    ];
    mocked.STANDARD_SUITES.splice(0, mocked.STANDARD_SUITES.length, ...suites);
    mocked.STANDARD_SCENARIOS.splice(
      0,
      mocked.STANDARD_SCENARIOS.length,
      ...suites.map((suite) => suite.scenario)
    );
  };

  const standardAnswers = (prompt: string): string => {
    if (prompt.startsWith('What is 9')) return 'Work: 9 + 9.\nAnswer: 18';
    if (prompt.startsWith('What is 6')) return 'Answer: 41';
    return 'The colour is **Blue**.';
  };

  beforeEach(() => {
    useStandardSuites();
    mockAnswerFor = standardAnswers;
    mockModelState.models = [baseModel({ id: 1, modelName: 'Small' })];
    rememberModelContextCapacity(1, 8192);
  });

  afterAll(() => {
    const mocked = jest.requireMock('../utils/devBenchmark/standard/suites');
    mocked.STANDARD_SUITES.splice(0);
    mocked.STANDARD_SCENARIOS.splice(0);
  });

  it('runs only the standard suites, each item in a chat of its own, without a retry', async () => {
    await runDevBenchmark({ db, mode: 'standard' });

    const { run } = useDevBenchmarkStore.getState();
    const model = run!.models[0]!;
    expect(run!.status).toBe('finished');
    expect(model.baseSkipped).toBe(true);
    expect(model.scenarios).toEqual([]);
    const [math, needle] = model.standardScenarios!;
    expect(math!.turns.map((turn) => turn.verdict)).toEqual(['pass', 'fail']);
    expect(math!.turns.map((turn) => turn.attempts.length)).toEqual([1, 1]);
    expect(math!.turns[1]!.attempts[0]!.findings[0]).toMatchObject({
      check: 'wrong-answer',
      expected: '42',
      actual: '41',
    });
    expect(needle!.turns[0]!.verdict).toBe('pass');
    expect(
      mockLlm.sendChatMessage.mock.calls.map(([prompt]) => prompt)
    ).toEqual([
      'What is 9 plus 9?',
      'What is 6 times 7?',
      'Short haystack. Which colour?',
    ]);
    expect(mockDeleteChat).toHaveBeenCalledTimes(3);
    expect(isModelTested(model)).toBe(true);
  });

  it('skips a needle that does not fit the context window instead of failing it', async () => {
    await runDevBenchmark({ db, mode: 'standard' });

    const needle =
      useDevBenchmarkStore.getState().run!.models[0]!.standardScenarios![1]!;
    expect(needle.turns[1]).toMatchObject({
      verdict: 'pass',
      attempts: [],
      skipped: expect.stringContaining('context window'),
    });
    expect(
      suiteAccuracies(useDevBenchmarkStore.getState().run!)[1]
    ).toMatchObject({ correct: 1, judged: 1 });
  });

  it('gives no PM Gate Score, no records and no read aloud', async () => {
    await runDevBenchmark({ db, mode: 'standard' });

    const { run } = useDevBenchmarkStore.getState();
    expect(run!.score).toBeUndefined();
    expect(run!.records).toBeUndefined();
    expect(mockRunReverbPhase).not.toHaveBeenCalled();
    expect(standardScore(run!)).toBe(Math.round((50 + 100) / 2));
  });

  it('keeps the memory setting fixed while it runs and gives it back', async () => {
    await runDevBenchmark({ db, mode: 'standard' });

    expect(new Set(mockMemoriesAtSend)).toEqual(new Set(['auto']));
    expect(mockSettings.conversationMemory).toBe('medium');
  });

  it('resumes without asking a finished item again', async () => {
    let sends = 0;
    mockAnswerFor = (prompt) => {
      sends += 1;
      if (sends === 2) stopDevBenchmark();
      return standardAnswers(prompt);
    };
    await runDevBenchmark({ db, mode: 'standard' });
    mockAnswerFor = standardAnswers;
    await refreshResumableReport();
    const { resumable } = useDevBenchmarkStore.getState();
    const finishedBefore = resumable!.run.models[0]!.standardScenarios!.reduce(
      (total, item) => total + item.turns.length,
      0
    );
    mockLlm.sendChatMessage.mockClear();

    await runDevBenchmark({ db, mode: 'full', resume: resumable! });

    const { run } = useDevBenchmarkStore.getState();
    expect(run!.mode).toBe('standard');
    expect(run!.status).toBe('finished');
    expect(finishedBefore).toBeGreaterThan(0);
    expect(mockLlm.sendChatMessage).toHaveBeenCalledTimes(3 - finishedBefore);
  });

  it('runs the standard suites in wide mode too, between the base set and the variants', async () => {
    runScenarios([BASE_CHAT_SCENARIO]);
    mockAnswerFor = (prompt) =>
      prompt.startsWith('What') || prompt.includes('haystack')
        ? standardAnswers(prompt)
        : goodAnswer(prompt);

    await runDevBenchmark({ db, mode: 'wide' });

    const model = useDevBenchmarkStore.getState().run!.models[0]!;
    expect(model.scenarios.map((item) => item.scenarioId)).toEqual([
      'base-chat',
    ]);
    expect(model.standardScenarios).toHaveLength(2);
    expect(model.standardTurnsPlanned).toBe(4);
  });
});

jest.mock('../utils/devBenchmark/goldenStorage', () => {
  const stored = new Map<string, string>();
  return {
    loadGolden: async (device: string, model: string) =>
      stored.get(`${device}|${model}`) ?? null,
    saveGolden: async (device: string, model: string, prefix: string) => {
      stored.set(`${device}|${model}`, prefix);
    },
    forgetGoldens: () => stored.clear(),
  };
});

describe('runDevBenchmark in extended mode', () => {
  const extendedModule = jest.requireActual(
    '../utils/devBenchmark/extended/suites'
  );
  const originalSuites = [...extendedModule.EXTENDED_SUITES];
  const originalScenarios = [...extendedModule.EXTENDED_SCENARIOS];

  const memoryScenario: Scenario = {
    id: 'ext-multiturn-probe',
    version: 1,
    title: 'Multi-turn probe',
    turnTimeoutMs: 60_000,
    noRetry: true,
    turns: [
      {
        id: 'ext.multiturn.probe.t1',
        prompt: 'Remember: cat Pistachio.',
        language: 'en',
      },
      {
        id: 'ext.multiturn.probe',
        prompt: 'What is my cat called?',
        language: 'en',
        extended: {
          suite: 'multiturn',
          item: 'probe',
          rules: [{ type: 'includes', anyOf: ['Pistachio'] }],
        },
      },
    ],
  };

  const documentScenario: Scenario = {
    id: 'ext-rag-probe',
    version: 1,
    title: 'Document probe',
    turnTimeoutMs: 60_000,
    noRetry: true,
    document: { name: 'probe.txt', text: 'Nothing here.' },
    turns: [
      {
        id: 'ext.rag.probe',
        prompt: 'Who owns it?',
        language: 'en',
        extended: {
          suite: 'rag',
          item: 'probe',
          rules: [{ type: 'declinesFromDocument' }],
        },
      },
    ],
  };

  const answers = (prompt: string): string => {
    if (prompt.startsWith('Remember')) return 'Noted.';
    if (prompt.startsWith('What is my cat')) return 'Your cat is Mochi.';
    if (prompt.startsWith('Count from one')) return 'one, two, three, four';
    return 'ok';
  };

  beforeEach(() => {
    jest.requireMock('../utils/devBenchmark/goldenStorage').forgetGoldens();
    const suites = [
      {
        id: 'multiturn',
        title: 'Multi-turn memory',
        estimatedTurnMs: 1,
        scenarios: [memoryScenario],
      },
      {
        id: 'rag',
        title: 'Document faithfulness',
        estimatedTurnMs: 1,
        scenarios: [documentScenario],
      },
    ];
    extendedModule.EXTENDED_SUITES.splice(0, Infinity, ...suites);
    extendedModule.EXTENDED_SCENARIOS.splice(
      0,
      Infinity,
      memoryScenario,
      documentScenario
    );
    const standard = jest.requireMock('../utils/devBenchmark/standard/suites');
    standard.STANDARD_SUITES.splice(0);
    standard.STANDARD_SCENARIOS.splice(0);
    mockAnswerFor = answers;
    mockModelState.models = [
      baseModel({ id: 1, modelName: 'Qwen 3.5 - 0.8B' }),
      baseModel({ id: 2, modelName: 'Small' }),
    ];
    rememberModelContextCapacity(1, 8192);
    mockLlm.runBenchmark.mockClear();
    mockLlm.runBenchmark.mockImplementation((async () => ({
      totalTime: 1000,
      timeToFirstToken: 250,
      tokensPerSecond: 20,
      tokensGenerated: 64,
      peakMemory: GB,
      promptTokens: 128,
      text: 'one, two, three, four',
    })) as never);
  });

  afterAll(() => {
    extendedModule.EXTENDED_SUITES.splice(0, Infinity, ...originalSuites);
    extendedModule.EXTENDED_SCENARIOS.splice(0, Infinity, ...originalScenarios);
  });

  it('runs only the reference models, since a model costs about an hour in this mode', async () => {
    await runDevBenchmark({ db, mode: 'extended' });

    expect(
      useDevBenchmarkStore
        .getState()
        .run!.models.map((model) => model.modelName)
    ).toEqual(['Qwen 3.5 - 0.8B']);
  });

  it('reads the footprint before load only after the previous model is released', async () => {
    mockFootprintBytes = 900;
    try {
      await runDevBenchmark({ db, mode: 'extended' });
    } finally {
      mockFootprintBytes = null;
    }

    const model = useDevBenchmarkStore.getState().run!.models[0]!;
    expect(model.memoryLedger!.beforeLoadBytes).toBe(100);
  });

  it('runs the speed protocol with a discarded warm-up and three timed repeats per step', async () => {
    await runDevBenchmark({ db, mode: 'extended' });

    const model = useDevBenchmarkStore.getState().run!.models[0]!;
    const protocol = model.speedProtocol!;
    expect(protocol.ladder.map((step) => step.requestedTokens)).toEqual([
      128, 512, 1024, 2048,
    ]);
    expect(protocol.ladder[0]!.decodeTokPerS!.samples).toHaveLength(3);
    expect(protocol.ladder[0]!.prefillTokPerS!.median).toBeCloseTo(512);
    expect(protocol.golden.status).toBe('captured');
    expect(protocol.excludedFromScore).toBe(false);
    expect(model.speed!.tokPerSRepeats).toEqual([20, 20, 20]);
    expect(mockLlm.runBenchmark).toHaveBeenCalledTimes(1 + 1 + 4 * 4);
  });

  it('excludes the speed numbers when the greedy prefix no longer matches the golden one', async () => {
    await runDevBenchmark({ db, mode: 'extended' });
    mockLlm.runBenchmark.mockImplementation((async () => ({
      totalTime: 1000,
      timeToFirstToken: 250,
      tokensPerSecond: 20,
      tokensGenerated: 64,
      peakMemory: GB,
      promptTokens: 128,
      text: 'uno, dos, tres, cuatro',
    })) as never);

    await runDevBenchmark({ db, mode: 'extended' });

    const protocol =
      useDevBenchmarkStore.getState().run!.models[0]!.speedProtocol!;
    expect(protocol.golden.status).toBe('mismatch');
    expect(protocol.excludedFromScore).toBe(true);
  });

  it('scores the checked turn of a multi-turn chat, gives no retry and no PM Gate Score', async () => {
    await runDevBenchmark({ db, mode: 'extended' });

    const { run } = useDevBenchmarkStore.getState();
    const model = run!.models[0]!;
    const memory = model.standardScenarios!.find(
      (item) => item.scenarioId === 'ext-multiturn-probe'
    )!;
    expect(memory.turns.map((turn) => turn.attempts.length)).toEqual([1, 1]);
    expect(memory.turns[1]!.verdict).toBe('fail');
    expect(run!.score).toBeUndefined();
    expect(run!.extendedScore).toBe(0);
    expect(run!.suites!.map((suite) => suite.id)).toEqual(['multiturn', 'rag']);
    expect(mockRunReverbPhase).not.toHaveBeenCalled();
  });

  it('skips document scenarios when the search model is not available', async () => {
    await runDevBenchmark({ db, mode: 'extended' });

    const model = useDevBenchmarkStore.getState().run!.models[0]!;
    const rag = model.standardScenarios!.find(
      (item) => item.scenarioId === 'ext-rag-probe'
    )!;
    expect(rag.turns[0]).toMatchObject({
      attempts: [],
      skipped: expect.stringContaining('search model'),
    });
    expect(isModelTested(model)).toBe(true);
  });
});
