import {
  BACKGROUND_RELEASE_DELAY_MS,
  MODEL_WARMUP_TIMEOUT_MS,
  holdBackgroundUtilityUntil,
  holdNextTurnUntil,
  keepUtilityPrefixWarm,
  useLLMStore,
  FIRST_TOKEN_TIMEOUT_MS,
  modelNeedsUpdateCopy,
} from '../store/llmStore';
import Toast from 'react-native-toast-message';
import {
  BIGGER_MODEL_REFUSED_KEY,
  PHONE_ANSWERS_INSTEAD,
} from '../constants/hosted-models';
import { LLMEngine } from '../utils/llmEngine';
import { HostedLLMEngine } from '../utils/hostedLLMEngine';
import * as chatRepository from '../database/chatRepository';
import type { Message } from '../database/chatRepository';
import type { Model } from '../database/modelRepository';
import type { SQLiteDatabase } from 'expo-sqlite';
import * as Feedback from '../utils/Feedback';
import { prepareMessagesForLLM } from '../utils/promptUtils';
import { questionTurnOf } from '../utils/answerLanguageTurn';
import type { LLMMessage } from '../types/llmMessage';
import { useSettingsStore } from '../store/settingsStore';
import { useWebSearchStore } from '../store/webSearchStore';
import { OPENING_WELCOMES } from '../constants/opening-greetings';
import { existingFiles } from '../__mocks__/expo-file-system';
import { announceModelFilesReplaced } from '../utils/modelFilesReplaced';
import {
  forgetModelContextCapacities,
  rememberModelContextCapacity,
} from '../utils/modelContextCapacity';
import { GROUNDED_ANSWER_TOKEN_LIMIT } from '../constants/context-window';

const memoryProbe = { samples: [] as number[], available: false };
jest.mock('../modules/memory-probe', () => ({
  PHYS_FOOTPRINT_METRIC: 'phys_footprint',
  TOTAL_PSS_METRIC: 'total_pss',
  isPhysFootprintAvailable: () => memoryProbe.available,
  isMemoryMetricAvailable: () => memoryProbe.available,
  memorySampleIntervalMs: () => 250,
  getPhysFootprintBytes: () => memoryProbe.samples.shift() ?? null,
  getMemoryFootprintBytes: () => memoryProbe.samples.shift() ?? null,
  releaseMlxCache: jest.fn(),
}));

jest.mock('../database/chatRepository');
jest.mock('../utils/llmEngine', () => ({ LLMEngine: { load: jest.fn() } }));
jest.mock('../utils/hostedLLMEngine', () => ({
  HostedLLMEngine: { load: jest.fn(async () => mockInstance) },
  hostedFailureOf: (error: { failure?: string }) =>
    error?.failure ?? 'unreachable',
}));
jest.mock('../utils/Feedback', () => ({
  Feedback: { firstToken: jest.fn() },
}));
jest.mock('../utils/promptUtils', () => ({
  prepareMessagesForLLM: jest.fn(() => [
    { role: 'system', content: 'You are helpful.' },
    { role: 'user', content: 'hello' },
    { role: 'assistant', content: '' },
  ]),
  focusedRetrySystemPrompt: jest.fn(() => 'Answer from the quoted lines.'),
  answerLanguageOf: jest.requireActual('../utils/promptUtils').answerLanguageOf,
}));
jest.mock('../constants/default-benchmark', () => ({
  BENCHMARK_PROMPT: 'benchmark prompt text',
  BENCHMARK_TOKEN_TARGET: 128,
  BENCHMARK_WARMUP_RUNS: 1,
  BENCHMARK_ITERATIONS: 3,
  BENCHMARK_GENERATION_CONFIG: { temperature: 0.01, topP: 1, minP: 0 },
}));
const cpu = { lacksLseAtomics: false };
jest.mock('../utils/cpuSupport', () => ({
  cpuLacksLseAtomics: () => Promise.resolve(cpu.lacksLseAtomics),
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn().mockResolvedValue({ isConnected: true }) },
}));

const mockLLMEngine = LLMEngine as jest.Mocked<typeof LLMEngine>;
const mockPersistMessage = chatRepository.persistMessage as jest.Mock;
const mockMarkMessageStopped = chatRepository.markMessageStopped as jest.Mock;
const mockGetChatMessages = chatRepository.getChatMessages as jest.Mock;

const noSources = async () => ({
  context: [] as string[],
  sourceDocuments: [],
  preferredSourceDocuments: [],
});

const mockDb = {} as unknown as SQLiteDatabase;

const baseModel = {
  id: 1,
  modelName: 'Test LLM',
  source: 'remote' as const,
  isDownloaded: true,
  modelPath: 'https://example.com/model.pte',
  tokenizerPath: 'https://example.com/tokenizer.json',
  tokenizerConfigPath: 'https://example.com/tokenizer_config.json',
  thinking: false,
};

// Captures the token callback registered during loadModel so tests can fire tokens
let capturedTokenCallback: ((token: string) => void) | null | undefined = null;

const makeMockInstance = () => ({
  generate: jest.fn(),
  interrupt: jest.fn(),
  delete: jest.fn(),
  configure: jest.fn(),
  getGeneratedTokenCount: jest.fn(() => 10),
  lastGenerationStalled: jest.fn(() => false),
  setChatTemplateFlags: jest.fn(),
  primeKeptPrefix: jest.fn(async () => 0),
});

let mockInstance = makeMockInstance();

const WARMUP_REPLY = 'Hello';

beforeEach(() => {
  memoryProbe.available = false;
  memoryProbe.samples = [];
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});

  capturedTokenCallback = null;
  mockInstance = makeMockInstance();

  mockLLMEngine.load.mockImplementation(async (_namedSources, onToken) => {
    capturedTokenCallback = onToken;
    return mockInstance as unknown as LLMEngine;
  });

  useLLMStore.setState({
    isLoading: false,
    isGenerating: false,
    isProcessingPrompt: false,
    isBenchmarking: false,
    db: mockDb,
    model: null,
    performance: { tokenCount: 0, firstTokenTime: 0 },
    activeChatId: null,
    generatingForChatId: null,
    activeChatMessages: [],
    generationError: null,
  });

  // Default: settings already hydrated, so the hydration barrier is a no-op
  // for every test except the cold-start one below (which opts into false).
  useSettingsStore.setState({ hasHydrated: true, customSystemPrompt: '' });

  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});

  // Re-apply the load mock after clearAllMocks
  mockLLMEngine.load.mockImplementation(async (_namedSources, onToken) => {
    capturedTokenCallback = onToken;
    return mockInstance as unknown as LLMEngine;
  });
});

afterEach(async () => {
  await flushFrame();
  jest.restoreAllMocks();
});

// Helper to load a model and get the registered token callback
const loadModel = async (model = baseModel) => {
  await useLLMStore.getState().loadModel(model);
  mockInstance.generate.mockClear();
  return capturedTokenCallback!;
};

const flushFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

// ─── loadModel ───────────────────────────────────────────────────────────────

describe('loadModel', () => {
  it('sets isLoading during load then clears it', async () => {
    let wasLoading = false;
    mockLLMEngine.load.mockImplementation(async (...args) => {
      wasLoading = useLLMStore.getState().isLoading;
      capturedTokenCallback = args[1];
      return mockInstance as unknown as LLMEngine;
    });

    await useLLMStore.getState().loadModel(baseModel);

    expect(wasLoading).toBe(true);
    expect(useLLMStore.getState().isLoading).toBe(false);
  });

  it('skips reload for the same model id without hardReload', async () => {
    useLLMStore.setState({ model: baseModel });
    await useLLMStore.getState().loadModel(baseModel);
    expect(mockLLMEngine.load).not.toHaveBeenCalled();
  });

  it('leaves a model that needs its update unloaded, so the runner never gets a missing file', async () => {
    await useLLMStore.getState().loadModel({
      ...baseModel,
      isDownloaded: true,
      outdatedSources: ['https://example.com/v0.9.0/model.pte'],
      updateRequired: true,
    });
    expect(mockLLMEngine.load).not.toHaveBeenCalled();
  });

  it('tells the user a model needs its update instead of failing quietly', async () => {
    const toast = jest.spyOn(Toast, 'show');
    await useLLMStore.getState().loadModel({
      ...baseModel,
      isDownloaded: true,
      outdatedSources: ['https://example.com/v0.9.0/model.pte'],
      updateRequired: true,
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: modelNeedsUpdateCopy(baseModel.modelName),
      })
    );
    toast.mockRestore();
  });

  it('reloads a model whose files changed under it, after an update to a newer export', async () => {
    await useLLMStore.getState().loadModel(baseModel);
    mockLLMEngine.load.mockClear();

    await useLLMStore.getState().loadModel({
      ...baseModel,
      modelPath: 'https://example.com/v1.0.0/model.pte',
    });

    expect(mockLLMEngine.load).toHaveBeenCalledTimes(1);
  });

  it('loads the new files for the next message once an update replaced them', async () => {
    await useLLMStore.getState().loadModel(baseModel);
    mockLLMEngine.load.mockClear();

    announceModelFilesReplaced({
      ...baseModel,
      modelPath: 'https://example.com/v1.0.0/model.pte',
    });
    const heldModel = useLLMStore.getState().model!;
    await useLLMStore.getState().loadModel(heldModel);

    expect(heldModel.modelPath).toBe('https://example.com/v1.0.0/model.pte');
    expect(mockLLMEngine.load).toHaveBeenCalledTimes(1);
  });

  it('ignores an update of a model other than the one in use', async () => {
    await useLLMStore.getState().loadModel(baseModel);

    announceModelFilesReplaced({
      ...baseModel,
      id: baseModel.id + 1,
      modelPath: 'https://example.com/v1.0.0/other.pte',
    });

    expect(useLLMStore.getState().model).toBe(baseModel);
  });

  it('keeps the loaded model when it is asked for again with the same files', async () => {
    await useLLMStore.getState().loadModel(baseModel);
    mockLLMEngine.load.mockClear();

    await useLLMStore.getState().loadModel({ ...baseModel });

    expect(mockLLMEngine.load).not.toHaveBeenCalled();
  });

  it('reloads same model when hardReload=true', async () => {
    useLLMStore.setState({ model: baseModel });
    await useLLMStore.getState().loadModel(baseModel, true);
    expect(mockLLMEngine.load).toHaveBeenCalled();
  });

  describe('sources handed to the library', () => {
    const DOWNLOADED = {
      model: 'file:///documents/react-native-executorch/example.com_model.pte',
      tokenizer:
        'file:///documents/react-native-executorch/example.com_tokenizer.json',
      tokenizerConfig:
        'file:///documents/react-native-executorch/example.com_tokenizer_config.json',
    };

    const loadedSources = () => {
      const [namedSources] = mockLLMEngine.load.mock.calls[0];
      return {
        model: namedSources.modelSource,
        tokenizer: namedSources.tokenizerSource,
        tokenizerConfig: namedSources.tokenizerConfigSource,
      };
    };

    beforeEach(() => {
      existingFiles.clear();
      Object.values(DOWNLOADED).forEach((uri) => existingFiles.add(uri));
    });

    afterEach(() => existingFiles.clear());

    it('loads a downloaded model from its files, so no HEAD request goes out', async () => {
      await useLLMStore.getState().loadModel(baseModel);

      expect(loadedSources()).toEqual(DOWNLOADED);
    });

    it('passes the urls for a model that is not downloaded', async () => {
      await useLLMStore
        .getState()
        .loadModel({ ...baseModel, isDownloaded: false });

      expect(loadedSources()).toEqual({
        model: baseModel.modelPath,
        tokenizer: baseModel.tokenizerPath,
        tokenizerConfig: baseModel.tokenizerConfigPath,
      });
    });

    it('falls back to the url for a file missing from disk', async () => {
      existingFiles.delete(DOWNLOADED.tokenizerConfig);

      await useLLMStore.getState().loadModel(baseModel);

      expect(loadedSources()).toEqual({
        ...DOWNLOADED,
        tokenizerConfig: baseModel.tokenizerConfigPath,
      });
    });
  });

  it('calls delete on previous instance before loading new model', async () => {
    // Load first model
    await useLLMStore.getState().loadModel(baseModel);
    const firstInstance = mockInstance;

    // Load a different model
    mockInstance = makeMockInstance();
    mockLLMEngine.load.mockImplementation(async (...args) => {
      capturedTokenCallback = args[1];
      return mockInstance as unknown as LLMEngine;
    });
    await useLLMStore.getState().loadModel({ ...baseModel, id: 2 });

    expect(firstInstance.delete).toHaveBeenCalled();
  });

  it('refuses to load a model on a CPU without LSE atomics', async () => {
    cpu.lacksLseAtomics = true;
    try {
      await useLLMStore.getState().loadModel(baseModel);
    } finally {
      cpu.lacksLseAtomics = false;
    }
    expect(mockLLMEngine.load).not.toHaveBeenCalled();
    expect(useLLMStore.getState().model).toBeNull();
  });

  it('clears model and isLoading on load failure', async () => {
    mockLLMEngine.load.mockRejectedValue(new Error('load failed'));
    await useLLMStore.getState().loadModel(baseModel);
    expect(useLLMStore.getState().isLoading).toBe(false);
    expect(useLLMStore.getState().model).toBeNull();
  });

  it('serializes duplicate load requests for the same model', async () => {
    let finishLoad!: () => void;
    const loadGate = new Promise<void>((resolve) => {
      finishLoad = resolve;
    });
    mockLLMEngine.load.mockImplementationOnce(async (...args) => {
      capturedTokenCallback = args[1];
      await loadGate;
      return mockInstance as unknown as LLMEngine;
    });

    const first = useLLMStore.getState().loadModel(baseModel);
    const second = useLLMStore.getState().loadModel(baseModel);
    // The load chain hops through several awaits before reaching
    // load; a single microtask flush is not enough.
    await flushFrame();

    expect(mockLLMEngine.load).toHaveBeenCalledTimes(1);
    finishLoad();
    await Promise.all([first, second]);

    expect(mockLLMEngine.load).toHaveBeenCalledTimes(1);
  });
});

describe('runWithModelOffloaded', () => {
  it('unloads the LLM for the operation and restores it afterwards', async () => {
    await loadModel();
    const operation = jest.fn().mockResolvedValue('done');

    await expect(
      useLLMStore.getState().runWithModelOffloaded(operation)
    ).resolves.toBe('done');

    expect(mockInstance.delete).toHaveBeenCalledTimes(1);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(mockLLMEngine.load).toHaveBeenCalledTimes(2);
    expect(useLLMStore.getState().model).toEqual(baseModel);
    expect(useLLMStore.getState().isLoading).toBe(false);
  });

  it('restores the LLM when the offloaded operation fails', async () => {
    await loadModel();

    await expect(
      useLLMStore.getState().runWithModelOffloaded(async () => {
        throw new Error('embedding failed');
      })
    ).rejects.toThrow('embedding failed');

    expect(mockInstance.delete).toHaveBeenCalledTimes(1);
    expect(mockLLMEngine.load).toHaveBeenCalledTimes(2);
    expect(useLLMStore.getState().model).toEqual(baseModel);
  });

  it('serializes offloaded operations', async () => {
    await loadModel();
    let finishFirst!: () => void;
    let markFirstStarted!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      finishFirst = resolve;
    });
    const firstStarted = new Promise<void>((resolve) => {
      markFirstStarted = resolve;
    });
    const order: string[] = [];

    const first = useLLMStore.getState().runWithModelOffloaded(async () => {
      order.push('first-start');
      markFirstStarted();
      await firstGate;
      order.push('first-end');
    });
    const second = useLLMStore.getState().runWithModelOffloaded(async () => {
      order.push('second');
    });

    await firstStarted;
    expect(order).toEqual(['first-start']);

    finishFirst();
    await Promise.all([first, second]);

    expect(order).toEqual(['first-start', 'first-end', 'second']);
    expect(mockInstance.delete).toHaveBeenCalledTimes(2);
    expect(mockLLMEngine.load).toHaveBeenCalledTimes(3);
  });

  it('can leave the LLM unloaded until generation needs it', async () => {
    await loadModel();

    await useLLMStore
      .getState()
      .runWithModelOffloaded(async () => {}, { restore: false });

    expect(mockInstance.delete).toHaveBeenCalledTimes(1);
    expect(mockLLMEngine.load).toHaveBeenCalledTimes(1);

    await useLLMStore.getState().loadModel(baseModel);
    expect(mockLLMEngine.load).toHaveBeenCalledTimes(2);
  });
});

// ─── token callback ───────────────────────────────────────────────────────────

describe('token callback', () => {
  it('increments tokenCount on each token', async () => {
    const onToken = await loadModel();
    useLLMStore.setState({ isProcessingPrompt: true, isGenerating: true });

    onToken('hello');
    onToken(' world');
    await flushFrame();

    expect(useLLMStore.getState().performance.tokenCount).toBe(2);
  });

  it('sets firstTokenTime only on first token', async () => {
    const onToken = await loadModel();
    useLLMStore.setState({ isProcessingPrompt: true, isGenerating: true });

    onToken('first');
    await flushFrame();
    const firstTime = useLLMStore.getState().performance.firstTokenTime;
    expect(firstTime).toBeGreaterThan(0);

    onToken('second');
    await flushFrame();
    expect(useLLMStore.getState().performance.firstTokenTime).toBe(firstTime);
  });

  it('triggers Feedback.firstToken on first token when not benchmarking', async () => {
    const onToken = await loadModel();
    useLLMStore.setState({
      isProcessingPrompt: true,
      isGenerating: true,
      isBenchmarking: false,
    });

    onToken('first');

    expect(Feedback.Feedback.firstToken).toHaveBeenCalledTimes(1);
  });

  it('does not trigger Feedback.firstToken during benchmarking', async () => {
    const onToken = await loadModel();
    useLLMStore.setState({
      isProcessingPrompt: true,
      isGenerating: true,
      isBenchmarking: true,
    });

    onToken('first');

    expect(Feedback.Feedback.firstToken).not.toHaveBeenCalled();
  });

  it("appends token to the turn's own message when generating for active chat", async () => {
    const onToken = await loadModel();
    useLLMStore.setState({
      isProcessingPrompt: false,
      isGenerating: true,
      activeChatId: 5,
      generatingForChatId: 5,
      generatingMessageLocalId: 7,
      performance: { tokenCount: 1, firstTokenTime: 1 },
      activeChatMessages: [
        { id: 1, chatId: 5, role: 'user', content: 'Hi', timestamp: 0 },
        {
          id: -1,
          localId: 7,
          chatId: 5,
          role: 'assistant',
          content: '',
          timestamp: 0,
        },
      ],
    });

    onToken(' hello');
    await flushFrame();

    const messages = useLLMStore.getState().activeChatMessages;
    expect(messages[messages.length - 1].content).toBe(' hello');
  });

  it('does not append token when generatingForChatId differs from activeChatId', async () => {
    const onToken = await loadModel();
    useLLMStore.setState({
      isProcessingPrompt: false,
      isGenerating: true,
      activeChatId: 99, // user navigated away
      generatingForChatId: 5,
      performance: { tokenCount: 1, firstTokenTime: 1 },
      activeChatMessages: [
        {
          id: -1,
          chatId: 99,
          role: 'assistant',
          content: 'other chat',
          timestamp: 0,
        },
      ],
    });

    onToken('should not appear');

    const messages = useLLMStore.getState().activeChatMessages;
    expect(messages[0].content).toBe('other chat');
  });

  it('calls interrupt on first token when generation was cancelled (prefill interrupt)', async () => {
    const onToken = await loadModel();
    // Simulate: user cancelled (isProcessingPrompt=false, isGenerating=false) but first token arrived
    useLLMStore.setState({
      isProcessingPrompt: false,
      isGenerating: false,
      performance: { tokenCount: 0, firstTokenTime: 0 },
    });

    onToken('late token');

    expect(mockInstance.interrupt).toHaveBeenCalled();
  });
});

// ─── interrupt ───────────────────────────────────────────────────────────────

describe('interrupt', () => {
  it('calls llmInstance.interrupt when isGenerating', async () => {
    await loadModel();
    useLLMStore.setState({ isGenerating: true });

    useLLMStore.getState().interrupt();

    expect(mockInstance.interrupt).toHaveBeenCalled();
  });

  it('resets isGenerating and isProcessingPrompt', async () => {
    await loadModel();
    useLLMStore.setState({ isGenerating: true, isProcessingPrompt: true });

    useLLMStore.getState().interrupt();

    expect(useLLMStore.getState().isGenerating).toBe(false);
    expect(useLLMStore.getState().isProcessingPrompt).toBe(false);
  });

  it('resets isProcessingPrompt even when not isGenerating', () => {
    useLLMStore.setState({ isGenerating: false, isProcessingPrompt: true });

    useLLMStore.getState().interrupt();

    expect(useLLMStore.getState().isProcessingPrompt).toBe(false);
  });

  it('marks the answer stopped in the same turn as the press, not after the save', async () => {
    await loadModel();
    useLLMStore.setState({
      isGenerating: true,
      generatingMessageLocalId: 42,
      activeChatMessages: [
        {
          id: -1,
          localId: 42,
          role: 'assistant',
          content: 'half an answ',
          chatId: 1,
          timestamp: 0,
        },
      ],
    });

    useLLMStore.getState().interrupt();

    expect(useLLMStore.getState().activeChatMessages[0].stoppedByUser).toBe(
      true
    );
  });

  it('leaves other messages alone when it marks the stopped one', async () => {
    await loadModel();
    useLLMStore.setState({
      isGenerating: true,
      generatingMessageLocalId: 42,
      activeChatMessages: [
        {
          id: 7,
          localId: 41,
          role: 'assistant',
          content: 'an earlier answer',
          chatId: 1,
          timestamp: 0,
        },
        {
          id: -1,
          localId: 42,
          role: 'assistant',
          content: 'half an answ',
          chatId: 1,
          timestamp: 0,
        },
      ],
    });

    useLLMStore.getState().interrupt();

    const [earlier, stopped] = useLLMStore.getState().activeChatMessages;
    expect(earlier.stoppedByUser).toBeUndefined();
    expect(stopped.stoppedByUser).toBe(true);
  });

  it('does nothing when neither generating nor processing', () => {
    useLLMStore.setState({ isGenerating: false, isProcessingPrompt: false });
    expect(() => useLLMStore.getState().interrupt()).not.toThrow();
  });

  it('drops the empty placeholder and the live trace at once when stopped before any token', () => {
    useWebSearchStore.getState().setSearchingWeb(true);
    useWebSearchStore.getState().pushWebSearchEvent({ type: 'objectives' });
    useLLMStore.setState({
      isGenerating: false,
      isProcessingPrompt: true,
      generatingMessageLocalId: 3,
      activeChatMessages: [
        { id: 5, role: 'user', content: 'ping', chatId: 1, timestamp: 0 },
        {
          id: -1,
          localId: 3,
          role: 'assistant',
          content: '',
          chatId: 1,
          timestamp: 0,
        },
      ] as Message[],
    });

    useLLMStore.getState().interrupt();

    expect(
      useLLMStore.getState().activeChatMessages.map((m) => m.role)
    ).toEqual(['user']);
    expect(useWebSearchStore.getState().webSearchTrace).toEqual([]);
    expect(useWebSearchStore.getState().isSearchingWeb).toBe(false);
    expect(useLLMStore.getState().isProcessingPrompt).toBe(false);
  });

  it('interrupts a pending utility call such as the search planner', async () => {
    await loadModel();
    let release: (value: string) => void = () => {};
    mockInstance.generate.mockImplementationOnce(
      () => new Promise<string>((resolve) => (release = resolve))
    );
    const planning = useLLMStore
      .getState()
      .generateUtility([{ role: 'user', content: 'plan' }]);
    useLLMStore.setState({ isGenerating: false, isProcessingPrompt: true });

    useLLMStore.getState().interrupt();

    expect(mockInstance.interrupt).toHaveBeenCalled();
    release('');
    await planning;
  });
});

// ─── sendChatMessage ──────────────────────────────────────────────────────────

describe('sendChatMessage', () => {
  const settings = { systemPrompt: 'be helpful' };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    mockInstance.generate.mockResolvedValue('The answer is 42.');
  });

  it('shows an answer the model wrapped in a think block it never closed as the answer when thinking is off', async () => {
    useLLMStore.setState({ model: baseModel, activeChatId: 1 });
    mockInstance.generate.mockResolvedValueOnce(
      '<think>\n\n**Photosynthesis**\n\nPlants turn light into energy.'
    );

    await useLLMStore
      .getState()
      .sendChatMessage('Explain photosynthesis.', 1, noSources, {
        ...settings,
        thinkingEnabled: false,
      });

    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      '**Photosynthesis**\n\nPlants turn light into energy.'
    );
  });

  describe('a model that opens its think block from the chat template', () => {
    const lfm3 = {
      ...baseModel,
      modelName: 'LFM 3 - 1.7B',
      family: 'LFM 3',
      thinking: true,
    };

    it('shows the streamed reasoning inside a think block from the first token', async () => {
      useLLMStore.setState({
        model: lfm3,
        activeChatId: 1,
        activeChatMessages: [],
      });
      let seenWhileStreaming: string | undefined;
      mockInstance.generate.mockImplementationOnce(async () => {
        capturedTokenCallback!('We need');
        await flushFrame();
        seenWhileStreaming = useLLMStore
          .getState()
          .activeChatMessages.at(-1)?.content;
        capturedTokenCallback!(' to answer.</think>Blue sky.');
        await flushFrame();
        return 'We need to answer.</think>Blue sky.';
      });

      await useLLMStore
        .getState()
        .sendChatMessage('Why is the sky blue?', 1, noSources, {
          ...settings,
          thinkingEnabled: true,
        });

      expect(mockInstance.setChatTemplateFlags).toHaveBeenCalledWith({
        enable_thinking: true,
      });
      expect(seenWhileStreaming).toBe('<think>We need');
      expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
        '<think>We need to answer.</think>Blue sky.'
      );
    });

    it('runs a nudge retry with thinking switched off', async () => {
      (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
        { role: 'system', content: 'You are helpful.' },
        {
          role: 'user',
          content:
            'Kurs bitcoina wynosi dziś 98 000 USD. Kurs ethereum wynosi dziś 3 200 USD.\n\nporównaj kurs bitcoina i ethereum',
        },
      ]);
      const flagsSeenByRetry: unknown[] = [];
      mockInstance.generate
        .mockResolvedValueOnce(
          '</think>Bitcoin kosztuje obecnie około 98 000 USD i od tygodnia zyskuje na wartości.'
        )
        .mockImplementationOnce(async () => {
          flagsSeenByRetry.push(
            mockInstance.setChatTemplateFlags.mock.calls.at(-1)?.[0]
          );
          return 'Bitcoin kosztuje około 98 000 USD, a ethereum około 3 200 USD.';
        })
        .mockResolvedValue('');
      useLLMStore.setState({
        model: lfm3,
        activeChatId: 1,
        activeChatMessages: [],
      });
      const withSubQueries = async () => ({
        ...(await noSources()),
        webSubQueries: ['kurs bitcoin', 'kurs ethereum'],
      });

      await useLLMStore
        .getState()
        .sendChatMessage(
          'porównaj kurs bitcoina i ethereum',
          1,
          withSubQueries,
          {
            ...settings,
            thinkingEnabled: true,
          }
        );

      expect(flagsSeenByRetry).toEqual([{ enable_thinking: false }]);
      expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
        'Bitcoin kosztuje około 98 000 USD, a ethereum około 3 200 USD.'
      );
    });
  });

  it('ignores a stray close tag when the template already closed the think block', async () => {
    const lfm3 = {
      ...baseModel,
      modelName: 'LFM 3 - 1.7B',
      family: 'LFM 3',
      thinking: true,
    };
    useLLMStore.setState({
      model: lfm3,
      activeChatId: 1,
      activeChatMessages: [],
    });
    let seenWhileStreaming: string | undefined;
    mockInstance.generate.mockImplementationOnce(async () => {
      capturedTokenCallback!('Liście zmieniają kolor');
      await flushFrame();
      capturedTokenCallback!('</think>');
      capturedTokenCallback!(' jesienią.');
      await flushFrame();
      seenWhileStreaming = useLLMStore
        .getState()
        .activeChatMessages.at(-1)?.content;
      return 'Liście zmieniają kolor</think> jesienią.';
    });

    await useLLMStore.getState().sendChatMessage('a dlaczego?', 1, noSources, {
      ...settings,
      thinkingEnabled: false,
    });

    expect(seenWhileStreaming).toBe('Liście zmieniają kolor jesienią.');
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Liście zmieniają kolor jesienią.'
    );
  });

  describe('a close tag LFM 3 writes after its answer, with thinking off', () => {
    const lfm3 = {
      ...baseModel,
      modelName: 'LFM 3 - 1.7B',
      family: 'LFM 3',
      thinking: true,
    };
    const answer = 'The capital of Australia is Canberra.';
    const reasoning =
      'Okay, the user wants the capital of Australia. I should answer briefly.';

    const ask = () =>
      useLLMStore
        .getState()
        .sendChatMessage('What is the capital of Australia?', 1, noSources, {
          ...settings,
          thinkingEnabled: false,
        });

    const shownAnswer = () =>
      useLLMStore.getState().activeChatMessages.at(-1)?.content;

    const storedAnswer = () =>
      mockPersistMessage.mock.calls
        .map(([, message]) => message as Message)
        .findLast((message) => message.role === 'assistant')?.content;

    beforeEach(() => {
      useLLMStore.setState({
        model: lfm3,
        activeChatId: 1,
        activeChatMessages: [],
      });
    });

    it('stops the generation once the text after it repeats the answer, and keeps only the answer', async () => {
      let interruptsOnceRepeated = -1;
      let seenWhileStreaming: string | undefined;
      mockInstance.generate.mockImplementationOnce(async () => {
        capturedTokenCallback!(answer);
        await flushFrame();
        capturedTokenCallback!(
          '</think>The capital of Australia is Canberra. Yes, the capital of Australia'
        );
        capturedTokenCallback!(' is');
        expect(mockInstance.interrupt).not.toHaveBeenCalled();
        capturedTokenCallback!(' Canberra.');
        interruptsOnceRepeated = mockInstance.interrupt.mock.calls.length;
        capturedTokenCallback!(' It is home to Parliament House.');
        await flushFrame();
        seenWhileStreaming = shownAnswer();
        return `${answer}</think>The capital of Australia is Canberra. Yes, the capital of Australia is Canberra. It is home to Parliament House.`;
      });

      await ask();

      expect(interruptsOnceRepeated).toBe(1);
      expect(mockInstance.interrupt).toHaveBeenCalledTimes(1);
      expect(seenWhileStreaming).toBe(answer);
      expect(shownAnswer()).toBe(answer);
      expect(storedAnswer()).toBe(answer);
    });

    it('lets the answer after reasoning finish, then keeps only the answer', async () => {
      let seenWhileStreaming: string | undefined;
      mockInstance.generate.mockImplementationOnce(async () => {
        capturedTokenCallback!(reasoning);
        await flushFrame();
        capturedTokenCallback!(`</think>${answer}`);
        await flushFrame();
        seenWhileStreaming = shownAnswer();
        return `${reasoning}</think>${answer}`;
      });

      await ask();

      expect(seenWhileStreaming).toBe(reasoning);
      expect(mockInstance.interrupt).not.toHaveBeenCalled();
      expect(shownAnswer()).toBe(answer);
      expect(storedAnswer()).toBe(answer);
    });

    it('streams the next turn in full after a turn that ended at the tag', async () => {
      let seenInNextTurn: string | undefined;
      mockInstance.generate
        .mockImplementationOnce(async () => {
          capturedTokenCallback!(answer);
          capturedTokenCallback!(`</think>${answer}`);
          return `${answer}</think>${answer}`;
        })
        .mockImplementation(async () => {
          if (!useLLMStore.getState().isGenerating) return '';
          capturedTokenCallback!('Sydney is the largest city.');
          await flushFrame();
          seenInNextTurn = shownAnswer();
          return 'Sydney is the largest city.';
        });

      await ask();
      await ask();

      expect(seenInNextTurn).toBe('Sydney is the largest city.');
    });

    it('never shows a tag split across tokens, and still ends the answer at it', async () => {
      const seenWhileStreaming: (string | undefined)[] = [];
      mockInstance.generate.mockImplementationOnce(async () => {
        capturedTokenCallback!('Canberra.</th');
        await flushFrame();
        seenWhileStreaming.push(shownAnswer());
        capturedTokenCallback!('ink>Canberra.');
        await flushFrame();
        seenWhileStreaming.push(shownAnswer());
        return 'Canberra.</think>Canberra.';
      });

      await ask();

      expect(seenWhileStreaming).toEqual(['Canberra.', 'Canberra.']);
      expect(storedAnswer()).toBe('Canberra.');
    });

    it('does not let a frame left over from the answer stop the retry that follows it', async () => {
      (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
        { role: 'system', content: 'You are helpful.' },
        {
          role: 'user',
          content:
            'Kurs bitcoina wynosi dziś 98 000 USD. Kurs ethereum wynosi dziś 3 200 USD.\n\nporównaj kurs bitcoina i ethereum',
        },
      ]);
      const head = 'Bitcoin kosztuje obecnie około 98 000 USD.';
      const pendingFrames: FrameRequestCallback[] = [];
      const frames = jest
        .spyOn(global, 'requestAnimationFrame')
        .mockImplementation((frame) => pendingFrames.push(frame));
      let interruptsDuringRetry = -1;
      mockInstance.generate
        .mockImplementationOnce(async () => {
          capturedTokenCallback!(head);
          capturedTokenCallback!(`</think>${head}`);
          return `${head}</think>${head}`;
        })
        .mockImplementationOnce(async () => {
          const before = mockInstance.interrupt.mock.calls.length;
          pendingFrames.splice(0).forEach((frame) => frame(0));
          interruptsDuringRetry =
            mockInstance.interrupt.mock.calls.length - before;
          return 'Bitcoin kosztuje około 98 000 USD, a ethereum około 3 200 USD.';
        })
        .mockResolvedValue('');
      const withSubQueries = async () => ({
        ...(await noSources()),
        webSubQueries: ['kurs bitcoin', 'kurs ethereum'],
      });

      try {
        await useLLMStore
          .getState()
          .sendChatMessage(
            'porównaj kurs bitcoina i ethereum',
            1,
            withSubQueries,
            { ...settings, thinkingEnabled: false }
          );
      } finally {
        frames.mockRestore();
      }

      expect(interruptsDuringRetry).toBe(0);
    });
  });

  describe('a think block LFM 3 writes on its own, with thinking off', () => {
    const lfm3 = {
      ...baseModel,
      modelName: 'LFM 3 - 1.7B',
      family: 'LFM 3',
      thinking: true,
    };
    const plan =
      'The user wants to learn about quantum computing. I will cover qubits, then applications.';
    const answer =
      'Quantum computing uses qubits, which can hold a superposition of states.';

    const ask = (thinkingEnabled: boolean) =>
      useLLMStore
        .getState()
        .sendChatMessage(
          'Teach me about quantum computing and its potential applications.',
          1,
          noSources,
          { ...settings, thinkingEnabled }
        );

    const shownAnswer = () =>
      useLLMStore.getState().activeChatMessages.at(-1)?.content;

    const storedAnswer = () =>
      mockPersistMessage.mock.calls
        .map(([, message]) => message as Message)
        .findLast((message) => message.role === 'assistant')?.content;

    const streamChunks = (chunks: string[], seen: (string | undefined)[]) =>
      mockInstance.generate.mockImplementationOnce(async () => {
        for (const chunk of chunks) {
          capturedTokenCallback!(chunk);
          await flushFrame();
          seen.push(shownAnswer());
        }
        return chunks.join('');
      });

    beforeEach(() => {
      useLLMStore.setState({
        model: lfm3,
        activeChatId: 1,
        activeChatMessages: [],
      });
    });

    it('shows and stores only the answer after the block it closed', async () => {
      const seen: (string | undefined)[] = [];
      streamChunks(['<think>', plan, '</think>', '\n\n', answer], seen);

      await ask(false);

      expect(seen.filter((text) => text?.includes('think'))).toEqual([]);
      expect(seen.filter((text) => text?.includes('qubits, then'))).toEqual([]);
      expect(shownAnswer()).toBe(answer);
      expect(storedAnswer()).toBe(answer);
    });

    it('holds a block it never closed while it streams, then shows it as the answer', async () => {
      const seen: (string | undefined)[] = [];
      streamChunks(['<think>', '\n\n', answer], seen);

      await ask(false);

      expect(seen).toEqual(['', '', '']);
      expect(shownAnswer()).toBe(answer);
      expect(storedAnswer()).toBe(answer);
    });

    it('never shows a tag or the plan when the tags are split across tokens', async () => {
      const seen: (string | undefined)[] = [];
      streamChunks(['<thi', `nk>${plan}</th`, 'ink>', answer], seen);

      await ask(false);

      expect(seen).toEqual(['', '', '', answer]);
      expect(storedAnswer()).toBe(answer);
    });

    it('drops the bubble when the block it never closed only loops', async () => {
      const looped = '<think>cząstek cząstek cząstek cząstek cząstek';
      mockInstance.generate.mockImplementationOnce(async () => {
        capturedTokenCallback!(looped);
        await flushFrame();
        return looped;
      });

      await ask(false);

      expect(
        useLLMStore.getState().activeChatMessages.map((m) => m.role)
      ).toEqual(['user']);
      expect(useLLMStore.getState().generationError?.message).toBe(
        'Failed to generate a response.'
      );
    });

    it('keeps the reasoning in its block when thinking is on', async () => {
      const seen: (string | undefined)[] = [];
      streamChunks([plan, '</think>', answer], seen);

      await ask(true);

      expect(seen).toEqual([
        `<think>${plan}`,
        `<think>${plan}</think>`,
        `<think>${plan}</think>${answer}`,
      ]);
      expect(storedAnswer()).toBe(`<think>${plan}</think>${answer}`);
    });
  });

  it('runs a nudge retry of a suffix-thinking model with /no_think', async () => {
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      {
        role: 'user',
        content:
          'Kurs bitcoina wynosi dziś 98 000 USD. Kurs ethereum wynosi dziś 3 200 USD.\n\nporównaj kurs bitcoina i ethereum',
      },
    ]);
    mockInstance.generate
      .mockResolvedValueOnce(
        'Bitcoin kosztuje obecnie około 98 000 USD i od tygodnia zyskuje na wartości.'
      )
      .mockResolvedValueOnce(
        'Bitcoin kosztuje około 98 000 USD, a ethereum około 3 200 USD.'
      )
      .mockResolvedValue('');
    useLLMStore.setState({
      model: { ...baseModel, thinking: true },
      activeChatId: 1,
      activeChatMessages: [],
    });
    const withSubQueries = async () => ({
      ...(await noSources()),
      webSubQueries: ['kurs bitcoin', 'kurs ethereum'],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('porównaj kurs bitcoina i ethereum', 1, withSubQueries, {
        ...settings,
        thinkingEnabled: true,
      });

    const retry = mockInstance.generate.mock.calls[1][0] as LLMMessage[];
    expect(questionTurnOf(retry)!.content).toMatch(/ \/no_think$/);
  });

  it('interrupts a turn that yields no token within the first-token budget', async () => {
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
    mockInstance.generate.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          mockInstance.interrupt.mockImplementationOnce(() => resolve(''));
        })
    );
    jest.useFakeTimers();
    try {
      const sending = useLLMStore
        .getState()
        .sendChatMessage('hi', 1, noSources, settings);
      await jest.advanceTimersByTimeAsync(FIRST_TOKEN_TIMEOUT_MS + 1);
      await sending;
    } finally {
      jest.useRealTimers();
    }

    expect(mockInstance.interrupt).toHaveBeenCalled();
    expect(useLLMStore.getState().isGenerating).toBe(false);
    expect(useLLMStore.getState().isProcessingPrompt).toBe(false);
  });

  it('returns early when db is not set', async () => {
    useLLMStore.setState({ db: null });
    await useLLMStore.getState().sendChatMessage('hi', 1, noSources, settings);
    expect(mockPersistMessage).not.toHaveBeenCalled();
  });

  it('returns early when model is not loaded', async () => {
    useLLMStore.setState({ model: null });
    await useLLMStore.getState().sendChatMessage('hi', 1, noSources, settings);
    expect(mockPersistMessage).not.toHaveBeenCalled();
  });

  describe('a greeting that opens the chat', () => {
    const openChat = (activeChatMessages: Message[] = []) =>
      useLLMStore.setState({
        model: baseModel,
        activeChatId: 1,
        activeChatMessages,
      });

    const earlierTurn: Message[] = [
      { id: 1, chatId: 1, role: 'user', content: 'ping', timestamp: 0 },
      { id: 2, chatId: 1, role: 'assistant', content: 'pong', timestamp: 0 },
    ];

    afterEach(() => useSettingsStore.setState({ customSystemPrompt: '' }));

    const promptOptions = () =>
      (prepareMessagesForLLM as jest.Mock).mock.calls.at(-1)?.[4];

    const modelWelcome =
      'Hello! I am a private assistant running on your phone.\n\n' +
      '- Explain an idea\n- Draft a message\n- Summarize a file\n\n' +
      'Where shall we begin?';

    it('lets the model write the welcome, from the prepared one as its example', async () => {
      openChat();
      mockInstance.generate.mockResolvedValueOnce(modelWelcome);

      await useLLMStore
        .getState()
        .sendChatMessage('Hi!', 1, noSources, settings);

      expect(mockInstance.generate).toHaveBeenCalled();
      expect(promptOptions()).toEqual(
        expect.objectContaining({ openingWelcome: OPENING_WELCOMES.en })
      );
      expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
        modelWelcome
      );
    });

    it('does not spend a second generation on summarising a hello', async () => {
      openChat();
      mockInstance.generate.mockResolvedValueOnce(modelWelcome);

      await useLLMStore
        .getState()
        .sendChatMessage('Hi!', 1, noSources, settings);
      await flushFrame();

      expect(mockInstance.generate).toHaveBeenCalledTimes(1);
    });

    it('gathers no sources for a greeting', async () => {
      openChat();
      mockInstance.generate.mockResolvedValueOnce(modelWelcome);
      const buildSources = jest.fn(noSources);

      await useLLMStore
        .getState()
        .sendChatMessage('Hi!', 1, buildSources, settings);

      expect(buildSources).not.toHaveBeenCalled();
    });

    it.each([
      [
        'in another script',
        '안녕하세요! 무엇을 도와드릴까요? 저는 개인 비서입니다.',
      ],
      ['in another language', OPENING_WELCOMES.pl],
      ['with a bare greeting', 'Hi!'],
      ['with an essay', 'A greeting is a social ritual. '.repeat(40)],
    ])(
      'shows the prepared welcome when the model answers %s',
      async (_, strayed) => {
        openChat();
        mockInstance.generate.mockResolvedValueOnce(strayed);

        await useLLMStore
          .getState()
          .sendChatMessage('Hi!', 1, noSources, settings);

        expect(mockPersistMessage).toHaveBeenCalledWith(
          mockDb,
          expect.objectContaining({
            role: 'assistant',
            content: OPENING_WELCOMES.en,
          })
        );
      }
    );

    it('answers a greeting in the language it came in', async () => {
      openChat();
      mockInstance.generate.mockResolvedValueOnce(OPENING_WELCOMES.en);

      await useLLMStore
        .getState()
        .sendChatMessage('cześć', 1, noSources, settings);

      expect(useLLMStore.getState().activeChatMessages.at(-1)).toEqual(
        expect.objectContaining({
          role: 'assistant',
          content: OPENING_WELCOMES.pl,
        })
      );
    });

    it('keeps the greeting a welcome opens with, though the user wrote the same word', async () => {
      openChat();
      const polishWelcome =
        'Cześć! Jestem prywatnym asystentem działającym na Twoim telefonie.\n\n' +
        '- Wyjaśnię temat\n- Napiszę wiadomość\n- Streszczę dokument\n\n' +
        'Od czego zaczynamy?';
      mockInstance.generate.mockResolvedValueOnce(polishWelcome);

      await useLLMStore
        .getState()
        .sendChatMessage('cześć', 1, noSources, settings);

      expect(mockPersistMessage).toHaveBeenCalledWith(
        mockDb,
        expect.objectContaining({ role: 'assistant', content: polishWelcome })
      );
      expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
        polishWelcome
      );
    });

    describe('by model size', () => {
      const openChatWith = (parameters: number | undefined) =>
        useLLMStore.setState({
          model: { ...baseModel, parameters },
          activeChatId: 1,
          activeChatMessages: [],
        });

      it('hands a model under 0.6 billion parameters the prepared welcome without generating', async () => {
        openChatWith(0.49);
        mockInstance.generate.mockClear();

        await useLLMStore
          .getState()
          .sendChatMessage('cześć', 1, noSources, settings);

        expect(mockInstance.generate).not.toHaveBeenCalled();
        expect(useLLMStore.getState().activeChatMessages.at(-1)).toEqual(
          expect.objectContaining({
            role: 'assistant',
            content: OPENING_WELCOMES.pl,
          })
        );
        expect(mockPersistMessage).toHaveBeenCalledWith(
          mockDb,
          expect.objectContaining({ content: OPENING_WELCOMES.pl })
        );
      });

      it('finishes the turn cleanly, with no performance figures to show', async () => {
        openChatWith(0.49);

        await useLLMStore
          .getState()
          .sendChatMessage('Hi!', 1, noSources, settings);

        const state = useLLMStore.getState();
        expect(state.isGenerating).toBe(false);
        expect(state.isProcessingPrompt).toBe(false);
        expect(state.activeChatMessages.at(-1)?.tokensPerSecond).toBe(0);
      });

      it.each([0.75, 2.03])(
        'lets a %s billion parameter model write the welcome',
        async (parameters) => {
          openChatWith(parameters);
          mockInstance.generate.mockResolvedValueOnce(modelWelcome);

          await useLLMStore
            .getState()
            .sendChatMessage('Hi!', 1, noSources, settings);

          expect(mockInstance.generate).toHaveBeenCalled();
          expect(
            useLLMStore.getState().activeChatMessages.at(-1)?.content
          ).toBe(modelWelcome);
        }
      );

      it('lets a model of unknown size write the welcome', async () => {
        openChatWith(undefined);
        mockInstance.generate.mockResolvedValueOnce(modelWelcome);

        await useLLMStore
          .getState()
          .sendChatMessage('Hi!', 1, noSources, settings);

        expect(mockInstance.generate).toHaveBeenCalled();
      });
    });

    it('leaves a welcome the user stopped as they left it', async () => {
      openChat();
      mockInstance.generate.mockImplementationOnce(async () => {
        useLLMStore.getState().interrupt();
        return 'Hel';
      });

      await useLLMStore
        .getState()
        .sendChatMessage('Hi!', 1, noSources, settings);

      expect(mockPersistMessage).not.toHaveBeenCalledWith(
        mockDb,
        expect.objectContaining({ content: OPENING_WELCOMES.en })
      );
    });

    it('gives no example once the first message carries a task', async () => {
      openChat();

      await useLLMStore
        .getState()
        .sendChatMessage('hi, what is 6 times 7?', 1, noSources, settings);

      expect(promptOptions().openingWelcome).toBeUndefined();
    });

    it('gives no example when the conversation is already under way', async () => {
      openChat(earlierTurn);

      await useLLMStore
        .getState()
        .sendChatMessage('hi', 1, noSources, settings);

      expect(promptOptions().openingWelcome).toBeUndefined();
    });

    it('gives no example when the greeting comes with an image', async () => {
      openChat();

      await useLLMStore
        .getState()
        .sendChatMessage('hi', 1, noSources, settings, 'file://photo.jpg');

      expect(promptOptions().openingWelcome).toBeUndefined();
    });

    it('gives no example when the user has written their own instructions', async () => {
      openChat();
      useSettingsStore.setState({ customSystemPrompt: 'You are a pirate.' });

      await useLLMStore
        .getState()
        .sendChatMessage('hi', 1, noSources, settings);

      expect(promptOptions().openingWelcome).toBeUndefined();
    });
  });

  it('persists user message and assistant response', async () => {
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    expect(mockPersistMessage).toHaveBeenCalledTimes(2);
    expect(mockPersistMessage).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ role: 'user', content: 'ping' })
    );
    expect(mockPersistMessage).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        role: 'assistant',
        content: 'The answer is 42.',
      })
    );
  });

  it('keeps the user message when the turn is stopped while a model load is in flight', async () => {
    let finishLoad!: () => void;
    const loadGate = new Promise<void>((resolve) => {
      finishLoad = resolve;
    });
    mockLLMEngine.load.mockImplementationOnce(async (...args) => {
      capturedTokenCallback = args[1];
      await loadGate;
      return mockInstance as unknown as LLMEngine;
    });

    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    const switching = useLLMStore
      .getState()
      .loadModel({ ...baseModel, id: 2, modelName: 'Other LLM' });
    const send = useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);
    await flushFrame();

    useLLMStore.getState().interrupt();
    finishLoad();
    await switching;
    await send;

    expect(mockPersistMessage).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ role: 'user', content: 'ping' })
    );
    expect(
      useLLMStore
        .getState()
        .activeChatMessages.some(
          (message) => message.role === 'user' && message.content === 'ping'
        )
    ).toBe(true);
  });

  it('does not wait for the model load to finish before saying the turn was stopped', async () => {
    let finishLoad!: () => void;
    const loadGate = new Promise<void>((resolve) => {
      finishLoad = resolve;
    });
    mockLLMEngine.load.mockImplementationOnce(async (...args) => {
      capturedTokenCallback = args[1];
      await loadGate;
      return mockInstance as unknown as LLMEngine;
    });

    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    const switching = useLLMStore
      .getState()
      .loadModel({ ...baseModel, id: 2, modelName: 'Other LLM' });
    const send = useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);
    await flushFrame();

    useLLMStore.getState().interrupt();
    await send;

    expect(mockMarkMessageStopped).toHaveBeenCalledWith(mockDb, 42);

    finishLoad();
    await switching;
  });

  it('marks the stopped turn so the chat can say it was stopped', async () => {
    let finishLoad!: () => void;
    const loadGate = new Promise<void>((resolve) => {
      finishLoad = resolve;
    });
    mockLLMEngine.load.mockImplementationOnce(async (...args) => {
      capturedTokenCallback = args[1];
      await loadGate;
      return mockInstance as unknown as LLMEngine;
    });

    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    const switching = useLLMStore
      .getState()
      .loadModel({ ...baseModel, id: 2, modelName: 'Other LLM' });
    const send = useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);
    await flushFrame();

    useLLMStore.getState().interrupt();
    finishLoad();
    await switching;
    await send;

    expect(mockMarkMessageStopped).toHaveBeenCalledWith(mockDb, 42);
    expect(
      useLLMStore
        .getState()
        .activeChatMessages.find((message) => message.role === 'user')
        ?.stoppedByUser
    ).toBe(true);
  });

  it('ends the turn at once when the stop lands while sources are still being gathered', async () => {
    let releaseSources!: () => void;
    const sourcesInFlight = async () => {
      await new Promise<void>((resolve) => {
        releaseSources = resolve;
      });
      return {
        context: [] as string[],
        sourceDocuments: [],
        preferredSourceDocuments: [],
      };
    };

    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    const send = useLLMStore
      .getState()
      .sendChatMessage('ping', 1, sourcesInFlight, settings);
    await flushFrame();

    useLLMStore.getState().interrupt();
    await send;

    expect(mockMarkMessageStopped).toHaveBeenCalledWith(mockDb, 42);
    expect(
      useLLMStore
        .getState()
        .activeChatMessages.find((message) => message.role === 'user')
        ?.stoppedByUser
    ).toBe(true);
    expect(useLLMStore.getState().retryArmedForChatId).toBe(1);

    releaseSources();
  });

  it('drops the stopped mark when the retry starts, not when it finishes', async () => {
    let releaseSources!: () => void;
    const sourcesInFlight = async () => {
      await new Promise<void>((resolve) => {
        releaseSources = resolve;
      });
      return {
        context: [] as string[],
        sourceDocuments: [],
        preferredSourceDocuments: [],
      };
    };

    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    const send = useLLMStore
      .getState()
      .sendChatMessage('ping', 1, sourcesInFlight, settings);
    await flushFrame();
    useLLMStore.getState().interrupt();
    await send;
    releaseSources();

    const stoppedQuestion = () =>
      useLLMStore
        .getState()
        .activeChatMessages.find((message) => message.role === 'user')
        ?.stoppedByUser;
    expect(stoppedQuestion()).toBe(true);

    const retry = useLLMStore.getState().retryLastGeneration();
    await flushFrame();

    expect(mockMarkMessageStopped).toHaveBeenLastCalledWith(mockDb, 42, false);
    expect(stoppedQuestion()).toBe(false);

    releaseSources();
    await retry;
  });

  it('marks the answer the user stopped mid-stream', async () => {
    let finishGeneration!: (response: string) => void;
    mockInstance.generate.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishGeneration = resolve;
        })
    );

    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    const send = useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);
    await flushFrame();

    useLLMStore.getState().interrupt();
    finishGeneration('The Roman Empire was');
    await send;

    expect(mockPersistMessage).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ role: 'assistant', stoppedByUser: true })
    );
    expect(
      useLLMStore
        .getState()
        .activeChatMessages.find((message) => message.role === 'assistant')
        ?.stoppedByUser
    ).toBe(true);
  });

  it('sets isProcessingPrompt at start and clears it on complete', async () => {
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    expect(useLLMStore.getState().isProcessingPrompt).toBe(false);
    expect(useLLMStore.getState().isGenerating).toBe(false);
  });

  it('clears the live web trace when generation fails before any token', async () => {
    mockInstance.generate
      .mockRejectedValueOnce(new Error('boom'))
      .mockRejectedValueOnce(new Error('boom'));
    useWebSearchStore.getState().pushWebSearchEvent({ type: 'objectives' });
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    expect(useWebSearchStore.getState().webSearchTrace).toEqual([]);
    expect(
      useLLMStore.getState().activeChatMessages.map((m) => m.role)
    ).toEqual(['user']);
  });

  it('adds user message and assistant placeholder to activeChatMessages before generating', async () => {
    let messagesBeforeGenerate: Message[] = [];
    let captured = false;
    mockInstance.generate.mockImplementation(async () => {
      if (!captured) {
        captured = true;
        messagesBeforeGenerate = useLLMStore.getState().activeChatMessages;
      }
      return 'response';
    });
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    expect(messagesBeforeGenerate).toHaveLength(2);
    expect(messagesBeforeGenerate[0].role).toBe('user');
    expect(messagesBeforeGenerate[1].role).toBe('assistant');
    expect(messagesBeforeGenerate[1].content).toBe('');
  });

  it('replaces assistant placeholder with persisted message id after generation', async () => {
    mockPersistMessage.mockResolvedValueOnce(41).mockResolvedValueOnce(42);
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    const messages = useLLMStore.getState().activeChatMessages;
    expect(messages).toHaveLength(2);
    expect(messages[0].id).toBe(41);
    expect(messages[1]).toEqual(
      expect.objectContaining({
        id: 42,
        role: 'assistant',
        content: 'The answer is 42.',
      })
    );
  });

  it('recovers gracefully when generation returns null', async () => {
    mockInstance.generate.mockResolvedValue(null);
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    expect(useLLMStore.getState().isGenerating).toBe(false);
    expect(useLLMStore.getState().isProcessingPrompt).toBe(false);
    // Only user message persisted, not assistant (no response)
    expect(mockPersistMessage).toHaveBeenCalledTimes(1);
  });

  it('recovers gracefully when an exception is thrown during generation', async () => {
    mockInstance.generate.mockRejectedValue(new Error('GPU crash'));
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    expect(useLLMStore.getState().isGenerating).toBe(false);
    expect(useLLMStore.getState().isProcessingPrompt).toBe(false);
    expect(useLLMStore.getState().generationError).toEqual({
      chatId: 1,
      message: 'Failed to generate a response.',
    });
    expect(mockInstance.delete).toHaveBeenCalled();
  });

  it.each([
    [
      'asks a hosted model once and blames the connection',
      'hosted:http://10.0.0.2:8080/v1',
      1,
      /^Can't reach your computer\./,
    ],
    [
      'asks an on-device model again with less',
      baseModel.modelPath,
      2,
      /^Failed to generate a response\.$/,
    ],
  ])('%s when the answer breaks', async (_rule, modelPath, attempts, error) => {
    await loadModel({ ...baseModel, modelPath });
    mockInstance.generate.mockReset().mockRejectedValue(new Error('gone'));
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    expect(mockInstance.generate).toHaveBeenCalledTimes(attempts);
    expect(useLLMStore.getState().generationError?.message).toMatch(error);
  });

  describe('asking a bigger model', () => {
    const biggerModel = {
      ...baseModel,
      id: 9,
      modelName: 'Big (your computer)',
      modelPath: 'hosted:http://10.0.0.2:8080/v1',
    };
    const answersOf = () =>
      useLLMStore
        .getState()
        .activeChatMessages.filter((message) => message.role === 'assistant')
        .map(({ id, content, modelName }) => ({ id, content, modelName }));

    const askThePhone = async () => {
      await loadModel();
      mockInstance.generate.mockResolvedValue('The answer is 42.');
      mockPersistMessage.mockResolvedValueOnce(41).mockResolvedValueOnce(42);
      useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
      await useLLMStore
        .getState()
        .sendChatMessage('ping', 1, noSources, settings);
    };

    it('replaces the phone answer and keeps the phone model loaded', async () => {
      await askThePhone();
      expect(useLLMStore.getState().biggerModelOffer).toEqual({
        chatId: 1,
        messageId: 42,
      });
      const biggerInstance = makeMockInstance();
      biggerInstance.generate.mockResolvedValue('A longer, better answer.');
      (HostedLLMEngine.load as jest.Mock).mockResolvedValueOnce(biggerInstance);
      mockPersistMessage.mockResolvedValueOnce(43);
      const onDeviceLoads = (LLMEngine.load as jest.Mock).mock.calls.length;

      await useLLMStore.getState().askBiggerModel(biggerModel);

      expect(answersOf()).toEqual([
        {
          id: 43,
          content: 'A longer, better answer.',
          modelName: 'Big (your computer)',
        },
      ]);
      expect(chatRepository.deleteMessage).toHaveBeenCalledWith(
        expect.anything(),
        42
      );
      expect(useLLMStore.getState().model?.id).toBe(baseModel.id);
      expect(mockInstance.delete).not.toHaveBeenCalled();
      expect(LLMEngine.load).toHaveBeenCalledTimes(onDeviceLoads);
      expect(biggerInstance.delete).toHaveBeenCalled();
      expect(useLLMStore.getState().biggerModelOffer).toBeNull();
    });

    it('puts the phone answer back when the bigger model cannot be reached', async () => {
      await askThePhone();
      (HostedLLMEngine.load as jest.Mock).mockRejectedValueOnce(
        new Error('offline')
      );

      await useLLMStore.getState().askBiggerModel(biggerModel);

      expect(answersOf()).toEqual([
        { id: 42, content: 'The answer is 42.', modelName: 'Test LLM' },
      ]);
      expect(chatRepository.deleteMessage).not.toHaveBeenCalled();
      expect(useLLMStore.getState().model?.id).toBe(baseModel.id);
      expect(mockInstance.delete).not.toHaveBeenCalled();
      expect(useLLMStore.getState().biggerModelOffer).toEqual({
        chatId: 1,
        messageId: 42,
      });
    });

    it('sends a hard question straight to the bigger model and comes back to the phone model', async () => {
      await loadModel();
      const biggerInstance = makeMockInstance();
      biggerInstance.generate.mockResolvedValue('A thorough answer.');
      (HostedLLMEngine.load as jest.Mock).mockResolvedValueOnce(biggerInstance);
      mockPersistMessage.mockResolvedValueOnce(41).mockResolvedValueOnce(42);
      useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
      const onDeviceLoads = (LLMEngine.load as jest.Mock).mock.calls.length;

      await useLLMStore
        .getState()
        .sendThroughBiggerModel(biggerModel, 'ping', 1, noSources, settings);

      expect(answersOf()).toEqual([
        {
          id: 42,
          content: 'A thorough answer.',
          modelName: 'Big (your computer)',
        },
      ]);
      expect(mockInstance.generate).not.toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ content: 'ping' })])
      );
      expect(useLLMStore.getState().model?.id).toBe(baseModel.id);
      expect(LLMEngine.load).toHaveBeenCalledTimes(onDeviceLoads);
    });

    it('keeps the one bubble of a question shown before the route was known', async () => {
      await loadModel();
      mockInstance.generate.mockResolvedValue('The answer is 42.');
      mockPersistMessage.mockResolvedValueOnce(41).mockResolvedValueOnce(42);
      useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });

      useLLMStore.getState().showQuestionAhead('ping', 1);
      const [shownAhead] = useLLMStore.getState().activeChatMessages;
      await useLLMStore
        .getState()
        .sendChatMessage('ping', 1, noSources, settings);

      expect(
        useLLMStore
          .getState()
          .activeChatMessages.map(({ id, role, localId }) => ({
            id,
            role,
            sameBubble: localId === shownAhead.localId,
          }))
      ).toEqual([
        { id: 41, role: 'user', sameBubble: true },
        { id: 42, role: 'assistant', sameBubble: false },
      ]);
    });

    it('lets the phone answer a hard question when the bigger model cannot be reached', async () => {
      await loadModel();
      (HostedLLMEngine.load as jest.Mock).mockRejectedValueOnce(
        new Error('offline')
      );
      mockInstance.generate.mockResolvedValue('The best the phone can do.');
      mockPersistMessage.mockResolvedValueOnce(41).mockResolvedValueOnce(42);
      useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });

      await useLLMStore
        .getState()
        .sendThroughBiggerModel(biggerModel, 'ping', 1, noSources, settings);

      expect(answersOf()).toEqual([
        {
          id: 42,
          content: 'The best the phone can do.',
          modelName: 'Test LLM',
        },
      ]);
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ text1: PHONE_ANSWERS_INSTEAD })
      );
      expect(useLLMStore.getState().generationError).toBeNull();
    });

    it('says the key was refused when that is why the phone answers a hard question', async () => {
      await loadModel();
      (HostedLLMEngine.load as jest.Mock).mockRejectedValueOnce(
        Object.assign(new Error('The server answered 401'), {
          failure: 'keyRefused',
        })
      );
      mockInstance.generate.mockResolvedValue('The best the phone can do.');
      mockPersistMessage.mockResolvedValueOnce(41).mockResolvedValueOnce(42);
      useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });

      await useLLMStore
        .getState()
        .sendThroughBiggerModel(biggerModel, 'ping', 1, noSources, settings);

      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ text1: BIGGER_MODEL_REFUSED_KEY })
      );
    });

    it('lets the phone answer when the bigger model fails halfway, asking the question once', async () => {
      await loadModel();
      const biggerInstance = makeMockInstance();
      biggerInstance.generate.mockRejectedValue(new Error('went silent'));
      (HostedLLMEngine.load as jest.Mock).mockResolvedValueOnce(biggerInstance);
      mockInstance.generate.mockResolvedValue('The best the phone can do.');
      mockPersistMessage.mockResolvedValueOnce(41).mockResolvedValueOnce(42);
      useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });

      await useLLMStore
        .getState()
        .sendThroughBiggerModel(biggerModel, 'ping', 1, noSources, settings);

      expect(
        useLLMStore
          .getState()
          .activeChatMessages.map(({ role, content }) => ({ role, content }))
      ).toEqual([
        { role: 'user', content: 'ping' },
        { role: 'assistant', content: 'The best the phone can do.' },
      ]);
      expect(useLLMStore.getState().generationError).toBeNull();
    });

    it('makes no offer for an answer that already came from outside the phone', async () => {
      await loadModel(biggerModel);
      mockInstance.generate.mockResolvedValue('From the computer.');
      mockPersistMessage.mockResolvedValueOnce(41).mockResolvedValueOnce(42);
      useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });

      await useLLMStore
        .getState()
        .sendChatMessage('ping', 1, noSources, settings);

      expect(useLLMStore.getState().biggerModelOffer).toBeNull();
    });
  });

  it('keeps the question and says the computer is out of reach when a hosted model cannot load', async () => {
    const hosted = {
      ...baseModel,
      modelPath: 'hosted:http://10.0.0.2:8080/v1',
    };
    (HostedLLMEngine.load as jest.Mock).mockRejectedValueOnce(
      new Error('offline')
    );
    useLLMStore.setState({
      model: hosted,
      activeChatId: 1,
      activeChatMessages: [],
    });
    void useLLMStore.getState().loadModel(hosted);

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    expect(mockInstance.generate).not.toHaveBeenCalled();
    expect(
      useLLMStore.getState().activeChatMessages.map((m) => m.content)
    ).toEqual(['ping']);
    expect(useLLMStore.getState().generationError?.message).toMatch(
      /^Can't reach your computer\./
    );
  });

  it('retries a failed generation without persisting the user message twice', async () => {
    mockPersistMessage.mockResolvedValueOnce(41).mockResolvedValueOnce(42);
    mockInstance.generate
      .mockRejectedValueOnce(new Error('out of memory'))
      .mockRejectedValueOnce(new Error('out of memory'))
      .mockResolvedValueOnce(WARMUP_REPLY)
      .mockResolvedValueOnce('Recovered answer');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);
    expect(mockPersistMessage).toHaveBeenCalledTimes(1);

    await useLLMStore.getState().retryLastGeneration();

    expect(mockPersistMessage).toHaveBeenCalledTimes(2);
    expect(
      mockPersistMessage.mock.calls.filter(
        ([, message]) => message.role === 'user'
      )
    ).toHaveLength(1);
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Recovered answer'
    );
  });

  it('retries once with a continuation nudge when the model produces a dangling list, then persists the combined answer', async () => {
    mockInstance.generate
      .mockResolvedValueOnce('Oto co warto zabrać:')
      .mockResolvedValueOnce('- Paszport\n- Bilet lotniczy')
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    expect(mockInstance.generate).toHaveBeenCalledTimes(3);
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Oto co warto zabrać:\n- Paszport\n- Bilet lotniczy'
    );
  });

  it('keeps the first answer when the continuation retry no longer fits the model context', async () => {
    mockInstance.generate
      .mockResolvedValueOnce('Oto co warto zabrać:')
      .mockRejectedValueOnce(
        new Error('num_prompt_tokens 2210 >= seq cap 2048')
      )
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Oto co warto zabrać:'
    );
  });

  it('shows what it has rather than a banner when the continuation retry is still a dangling list', async () => {
    mockInstance.generate
      .mockResolvedValueOnce('Oto co warto zabrać:')
      .mockResolvedValueOnce('Oto lista:');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    expect(mockInstance.generate).toHaveBeenCalledTimes(3);
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toContain(
      'Oto co warto zabrać:'
    );
  });

  it('keeps the original dangling text when the continuation nudge returns nothing', async () => {
    mockInstance.generate
      .mockResolvedValueOnce('Oto co warto zabrać:')
      .mockResolvedValueOnce('   ');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    expect(mockInstance.generate).toHaveBeenCalledTimes(3);
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Oto co warto zabrać:'
    );
  });

  it('gives the continuation nudge one language instruction, after the nudge, and continues from the dangling text', async () => {
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'co zabrać do samolotu?' },
      { role: 'system', content: '(Answer in Polish.)' },
    ]);
    mockInstance.generate
      .mockResolvedValueOnce('Oto co warto zabrać:')
      .mockResolvedValueOnce('- Paszport');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    const continuationMessages = mockInstance.generate.mock
      .calls[1][0] as LLMMessage[];

    expect(continuationMessages.slice(-3)).toEqual([
      { role: 'assistant', content: 'Oto co warto zabrać:' },
      {
        role: 'user',
        content: expect.stringContaining(
          'Continue now with ONLY the actual list items'
        ),
      },
      { role: 'system', content: '(Answer in Polish.)' },
    ]);
    expect(
      continuationMessages.filter((message) =>
        message.content.includes('Answer in')
      )
    ).toHaveLength(1);
  });

  it('spends the echo nudge, not the list nudge, when the reply is both', async () => {
    mockInstance.generate
      .mockResolvedValueOnce('Co zabrać do samolotu?:')
      .mockResolvedValueOnce('Zabierz paszport, bilet i ładowarkę.');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('Co zabrać do samolotu?', 1, noSources, settings);

    const nudge = mockInstance.generate.mock.calls[1]![0] as LLMMessage[];
    expect(questionTurnOf(nudge)!.content).toContain(
      'only repeated the question back'
    );
    expect(questionTurnOf(nudge)!.content).not.toContain(
      'ONLY the actual list items'
    );
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Zabierz paszport, bilet i ładowarkę.'
    );
  });

  it('nudges for the language, not the dangling list, when the answer drifted language (live-found)', async () => {
    const question = 'Kim był Kazimierz Wielki i czego dokonał?';
    const wrongLanguageDanglingAnswer =
      "Kazimierz Wielki (1310–1370) Polska'nın en son piastıydı. İşte maddeler:";
    mockInstance.generate
      .mockResolvedValueOnce(wrongLanguageDanglingAnswer)
      .mockResolvedValueOnce(
        'Kazimierz Wielki był królem Polski i zreformował prawo.'
      );
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(question, 1, noSources, settings);

    const nudge = mockInstance.generate.mock.calls[1]![0] as LLMMessage[];
    expect(questionTurnOf(nudge)!.content).toContain(
      'written in the wrong language'
    );
    expect(questionTurnOf(nudge)!.content).not.toContain(
      'ONLY the actual list items'
    );
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Kazimierz Wielki był królem Polski i zreformował prawo.'
    );
  });

  it('keeps a translation in the language the user asked for', async () => {
    mockInstance.generate.mockResolvedValueOnce(
      'Good morning, how are you? I hope you are doing well today.'
    );
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Przetłumacz na angielski: dzień dobry, jak się masz? Mam nadzieję, że dobrze.',
        1,
        noSources,
        settings
      );

    const prompts = mockInstance.generate.mock.calls.map(
      ([messages]) => (messages as { content: string }[]).at(-1)?.content ?? ''
    );
    expect(
      prompts.some((prompt) => prompt.includes('written in the wrong language'))
    ).toBe(false);
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Good morning, how are you? I hope you are doing well today.'
    );
  });

  it('nudges a photo sent without text toward the language of the conversation', async () => {
    mockInstance.generate
      .mockResolvedValueOnce(
        "Kazimierz Wielki (1310–1370) Polska'nın en son piastıydı. İşte maddeler:"
      )
      .mockResolvedValueOnce('Na zdjęciu jest zamek w Krakowie.');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [
        {
          id: 1,
          chatId: 1,
          role: 'user',
          content: 'Kim był Kazimierz Wielki i czego dokonał?',
          timestamp: 0,
        },
        {
          id: 2,
          chatId: 1,
          role: 'assistant',
          content: 'Był królem Polski.',
          timestamp: 0,
        },
      ],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('', 1, noSources, settings, '/local/castle.jpg');

    const nudge = mockInstance.generate.mock.calls[1]?.[0] as
      LLMMessage[] | undefined;
    expect(questionTurnOf(nudge ?? [])?.content).toContain(
      'written in the wrong language'
    );
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Na zdjęciu jest zamek w Krakowie.'
    );
  });

  it('spends one nudge and then keeps the answer rather than losing the turn (live-found)', async () => {
    const question = 'Kim był Kazimierz Wielki i czego dokonał?';
    const turkish =
      "Kazimierz Wielki (1310–1370) Polska'nın en son piastıydı. İşte maddeler:";
    mockInstance.generate
      .mockResolvedValueOnce(turkish)
      .mockResolvedValueOnce(turkish);
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(question, 1, noSources, settings);

    expect(mockInstance.generate).toHaveBeenCalledTimes(3);
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      turkish
    );
  });

  it('still generates a conversation digest after recovering via the continuation nudge', async () => {
    mockInstance.generate
      .mockResolvedValueOnce('Oto co warto zabrać:')
      .mockResolvedValueOnce('- Paszport\n- Bilet lotniczy')
      .mockResolvedValueOnce('Trip to London packing list.');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
      activeChatDigest: null,
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);
    await flushFrame();

    expect(mockInstance.generate).toHaveBeenCalledTimes(3);
    expect(useLLMStore.getState().activeChatDigest).toBe(
      'Trip to London packing list.'
    );
  });

  it('retries once when the model only talks about its sources, instead of failing', async () => {
    mockInstance.generate
      .mockResolvedValueOnce(
        'Dane pochodzą ze źródeł wyżej. Źródła to opisują, szczegóły są w źródłach.'
      )
      .mockResolvedValueOnce('Cena wynosi 3200 zł.')
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ile kosztuje?', 1, noSources, settings);

    const nudge = mockInstance.generate.mock.calls[1]![0] as LLMMessage[];
    expect(questionTurnOf(nudge)!.content).toContain(
      'only talked about the sources'
    );
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Cena wynosi 3200 zł.'
    );
  });

  it('shows the reply rather than destroying the turn when the circular retry does not help (live-found)', async () => {
    const circular =
      'Dane pochodzą ze źródeł wyżej. Źródła to opisują, szczegóły są w źródłach.';
    mockInstance.generate.mockResolvedValue(circular);
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ile kosztuje?', 1, noSources, settings);

    expect(mockInstance.generate).toHaveBeenCalledTimes(3);
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      circular
    );
  });

  it('keeps a well-cited answer that names its sources by number (live-found)', async () => {
    const cited =
      'Source 1 lists 162 g, Source 2 lists 146.9 x 70.5 x 7.2 mm, and Source 3 agrees.';
    mockInstance.generate.mockResolvedValue(cited);
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'What are the dimensions and weight?',
        1,
        noSources,
        settings
      );

    expect(mockInstance.generate).toHaveBeenCalledTimes(2);
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      cited
    );
  });

  it('retries once when the answer buries the figure the sources offer, and keeps a retry that states it (smoke T2)', async () => {
    const passage =
      'Warszawa z populacją 1,86 miliona mieszkańców jest ósmym co do wielkości miastem w Unii Europejskiej.';
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: `${passage}\n\nJaka jest populacja Warszawy?` },
    ]);
    const digest =
      'Źródła nie podają jednej, ostatecznej liczby populacji Warszawy. Mazowieckietg.pl pisze, że Warszawa z populacją 1,86 miliona mieszkańców jest ósmym miastem Unii.';
    mockInstance.generate
      .mockResolvedValueOnce(
        'Zgodnie z dostępnymi źródłami nie jest podana konkretna liczba ludności Warszawy.'
      )
      .mockResolvedValueOnce(digest)
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
    const factSources = async () => ({
      ...(await noSources()),
      webIntentKind: 'fact' as const,
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Jaka jest populacja Warszawy?',
        1,
        factSources,
        settings
      );

    const nudge = mockInstance.generate.mock.calls[1]![0] as LLMMessage[];
    expect(questionTurnOf(nudge)!.content).toContain('first sentence');
    expect(questionTurnOf(nudge)!.content).toContain('1,86 miliona');
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      digest
    );
  });

  it('judges the draft against the sources block only, not the question or the hints', async () => {
    const question = 'Ile to jest 2500 EUR w złotych?';
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      {
        role: 'user',
        content: `<sources>\n --- Source 1: Kantor --- \n Kantor czynny codziennie. \n --- End of Source 1 ---\n</sources>\n\nFigures found in the sources: 2500 EUR\n${question}`,
      },
    ]);
    mockInstance.generate
      .mockResolvedValueOnce('Źródła nie podają kursu euro.')
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
    const priceSources = async () => ({
      ...(await noSources()),
      webIntentKind: 'price' as const,
    });

    await useLLMStore
      .getState()
      .sendChatMessage(question, 1, priceSources, settings);

    const prompts = mockInstance.generate.mock.calls.map((call) =>
      JSON.stringify(call[0])
    );
    expect(
      prompts.some((prompt) => prompt.includes('does contain a figure'))
    ).toBe(false);
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Źródła nie podają kursu euro.'
    );
  });

  it('retries a refusal that names the model code and quotes the spec line holding the figure (release R-16)', async () => {
    const question = 'Jaką częstotliwość odświeżania ma Samsung QE65QN90D?';
    const specLine =
      "Przekątna ekranu w calach 65'' Format HD 4K Ultra HD Rozdzielczość 3840 x 2160 Częstotliwość odświeżania 144 Hz Tuner Analogowe , DVB-C , DVB-S2 , DVB-T2 (HEVC) Technologia HDR HDR10+ , HLG Tryb gra Dla graczy Smart TV Tizen Wi-Fi Bluetooth HDMI 4 USB 2 Klasa energetyczna G Waga 25 kg";
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      {
        role: 'user',
        content: `\n --- Source 1: Telewizor Samsung QE65QN90D QLED 65'' 4K Ultra HD Tizen --- \n ${specLine} \n --- End of Source 1 ---\n\n${question}`,
      },
    ]);
    const answer = 'Samsung QE65QN90D ma częstotliwość odświeżania 144 Hz.';
    mockInstance.generate
      .mockResolvedValueOnce(
        'Częstotliwość odświeżania telewizora Samsung QE65QN90D nie jest podana w dostarczonych źródłach.'
      )
      .mockResolvedValueOnce(answer)
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
    const specsSources = async () => ({
      ...(await noSources()),
      webIntentKind: 'specs' as const,
    });

    await useLLMStore
      .getState()
      .sendChatMessage(question, 1, specsSources, settings);

    const nudge = mockInstance.generate.mock.calls[1]![0] as LLMMessage[];
    expect(nudge.map((message) => message.role)).toEqual([
      'system',
      'user',
      'system',
    ]);
    expect(nudge[0]!.content).toBe('Answer from the quoted lines.');
    expect(questionTurnOf(nudge)!.content).toContain('quoted from the sources');
    expect(questionTurnOf(nudge)!.content).toContain('144 Hz');
    expect(questionTurnOf(nudge)!.content).toContain(question);
    expect(questionTurnOf(nudge)!.content).not.toContain('Klasa energetyczna');
    expect(questionTurnOf(nudge)!.content).not.toContain('--- Source 1');
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      answer
    );
  });

  it('retries once when the answer skips a sub-query the sources cover, naming that part', async () => {
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      {
        role: 'user',
        content:
          'Kurs bitcoina wynosi dziś 98 000 USD. Kurs ethereum wynosi dziś 3 200 USD.\n\nporównaj kurs bitcoina i ethereum',
      },
    ]);
    const complete =
      'Bitcoin kosztuje około 98 000 USD, a ethereum około 3 200 USD.';
    mockInstance.generate
      .mockResolvedValueOnce(
        'Bitcoin kosztuje obecnie około 98 000 USD i od tygodnia zyskuje na wartości.'
      )
      .mockResolvedValueOnce(complete)
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
    const withSubQueries = async () => ({
      ...(await noSources()),
      webSubQueries: ['kurs bitcoin', 'kurs ethereum'],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'porównaj kurs bitcoina i ethereum',
        1,
        withSubQueries,
        settings
      );

    const nudge = mockInstance.generate.mock.calls[1]![0] as LLMMessage[];
    expect(questionTurnOf(nudge)!.content).toContain(
      'does not address: "kurs ethereum"'
    );
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      complete
    );
  });

  it('keeps the first answer when the refining pass comes back with none of its figures (Pixel: "po refiningu 1 linijka")', async () => {
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      {
        role: 'user',
        content:
          'Kurs bitcoina wynosi dziś 98 000 USD. Kurs ethereum wynosi dziś 3 200 USD.\n\nporównaj kurs bitcoina i ethereum',
      },
    ]);
    const detailed =
      'Bitcoin kosztuje obecnie około 98 000 USD i od tygodnia zyskuje na wartości, ' +
      'notując najwyższy poziom od miesięcy. Wolumen obrotu również rośnie.';
    const thin = 'Kursy obu kryptowalut różnią się.';
    mockInstance.generate
      .mockResolvedValueOnce(detailed)
      .mockResolvedValueOnce(thin)
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
    const withSubQueries = async () => ({
      ...(await noSources()),
      webSubQueries: ['kurs bitcoin', 'kurs ethereum'],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'porównaj kurs bitcoina i ethereum',
        1,
        withSubQueries,
        settings
      );

    const nudge = mockInstance.generate.mock.calls[1]![0] as LLMMessage[];
    expect(questionTurnOf(nudge)!.content).toContain(
      'does not address: "kurs ethereum"'
    );
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      detailed
    );
  });

  it('keeps the first answer on screen while a nudge retry generates, then swaps once', async () => {
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      {
        role: 'user',
        content:
          'Kurs bitcoina wynosi dziś 98 000 USD. Kurs ethereum wynosi dziś 3 200 USD.\n\nporównaj kurs bitcoina i ethereum',
      },
    ]);
    const partial =
      'Bitcoin kosztuje obecnie około 98 000 USD i od tygodnia zyskuje na wartości.';
    const complete =
      'Bitcoin kosztuje około 98 000 USD, a ethereum około 3 200 USD.';
    const seenDuringRetry: { content?: string; isRefining: boolean }[] = [];
    mockInstance.generate
      .mockImplementationOnce(async () => {
        capturedTokenCallback!(partial);
        await flushFrame();
        return partial;
      })
      .mockImplementationOnce(async () => {
        capturedTokenCallback!('Bitcoin kosztuje');
        capturedTokenCallback!(' około 98 000 USD, a ethereum');
        await flushFrame();
        seenDuringRetry.push({
          content: useLLMStore.getState().activeChatMessages.at(-1)?.content,
          isRefining: useLLMStore.getState().isRefining,
        });
        return complete;
      })
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
    const withSubQueries = async () => ({
      ...(await noSources()),
      webSubQueries: ['kurs bitcoin', 'kurs ethereum'],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'porównaj kurs bitcoina i ethereum',
        1,
        withSubQueries,
        settings
      );

    expect(seenDuringRetry).toEqual([{ content: partial, isRefining: true }]);
    expect(useLLMStore.getState().isRefining).toBe(false);
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      complete
    );
  });

  it('stops refining even when the retry generation throws', async () => {
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      {
        role: 'user',
        content:
          'Kurs bitcoina wynosi dziś 98 000 USD. Kurs ethereum wynosi dziś 3 200 USD.\n\nporównaj kurs bitcoina i ethereum',
      },
    ]);
    mockInstance.generate
      .mockResolvedValueOnce(
        'Bitcoin kosztuje obecnie około 98 000 USD i od tygodnia zyskuje na wartości.'
      )
      .mockRejectedValueOnce(new Error('interrupted'))
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
    const withSubQueries = async () => ({
      ...(await noSources()),
      webSubQueries: ['kurs bitcoin', 'kurs ethereum'],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'porównaj kurs bitcoina i ethereum',
        1,
        withSubQueries,
        settings
      );

    expect(useLLMStore.getState().isRefining).toBe(false);
    expect(useLLMStore.getState().isGenerating).toBe(false);
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Bitcoin kosztuje obecnie około 98 000 USD i od tygodnia zyskuje na wartości.'
    );
  });

  it('keeps the first answer when the coverage retry still skips the aspect', async () => {
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'system', content: 'You are helpful.' },
      {
        role: 'user',
        content:
          'Kurs bitcoina wynosi dziś 98 000 USD. Kurs ethereum wynosi dziś 3 200 USD.\n\nporównaj kurs bitcoina i ethereum',
      },
    ]);
    const partial =
      'Bitcoin kosztuje obecnie około 98 000 USD i od tygodnia zyskuje na wartości.';
    mockInstance.generate
      .mockResolvedValueOnce(partial)
      .mockResolvedValueOnce(
        'Bitcoin wciąż kosztuje około 98 000 USD i dalej zyskuje na wartości.'
      )
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
    const withSubQueries = async () => ({
      ...(await noSources()),
      webSubQueries: ['kurs bitcoin', 'kurs ethereum'],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'porównaj kurs bitcoina i ethereum',
        1,
        withSubQueries,
        settings
      );

    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      partial
    );
  });

  it('retries once when the model echoes the question back, instead of failing the turn', async () => {
    mockInstance.generate
      .mockResolvedValueOnce('co zabrać do samolotu?')
      .mockResolvedValueOnce(
        'Zabierz paszport, bilet, ładowarkę i lekką kurtkę.'
      )
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Zabierz paszport, bilet, ładowarkę i lekką kurtkę.'
    );
  });

  it('says plainly there is no answer instead of echoing the question back (live-found)', async () => {
    mockInstance.generate.mockResolvedValue('co zabrać do samolotu?');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    expect(mockInstance.generate).toHaveBeenCalledTimes(3);
    expect(useLLMStore.getState().generationError).toBeNull();
    const shown = useLLMStore.getState().activeChatMessages.at(-1)?.content;
    expect(shown).not.toBe('co zabrać do samolotu?');
    expect(shown).toContain('Nie udało mi się odpowiedzieć');
  });

  it('gives the no-answer line in the language of the question', async () => {
    mockInstance.generate.mockResolvedValue('what should I pack for a flight?');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'what should I pack for a flight?',
        1,
        noSources,
        settings
      );

    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toContain(
      'could not answer this question'
    );
  });

  it('fails the turn when the model produces only a think block (live-found)', async () => {
    mockInstance.generate.mockResolvedValue('<think>\n\n</think>');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    expect(useLLMStore.getState().generationError).toEqual({
      chatId: 1,
      message: 'Failed to generate a response.',
    });
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).not.toBe(
      '<think>\n\n</think>'
    );
  });

  it('lets the previous turn finish its digest before the next turn touches the model', async () => {
    let releaseDigest: (value: string) => void = () => {};
    mockInstance.generate
      .mockResolvedValueOnce('First answer with enough words to digest.')
      .mockImplementationOnce(
        () => new Promise<string>((resolve) => (releaseDigest = resolve))
      )
      .mockResolvedValueOnce('Second answer.')
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('first question please', 1, noSources, settings);
    await flushFrame();
    expect(mockInstance.generate).toHaveBeenCalledTimes(2);

    const second = useLLMStore
      .getState()
      .sendChatMessage('second question please', 1, noSources, settings);
    await flushFrame();
    expect(mockInstance.generate).toHaveBeenCalledTimes(2);

    releaseDigest('a digest');
    await second;
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Second answer.'
    );
  });

  it('keeps the model loaded when the user stops during the web search', async () => {
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
    const stoppedSearch = async () => {
      useLLMStore.getState().interrupt();
      throw new Error('Web search aborted');
    };

    await useLLMStore
      .getState()
      .sendChatMessage('cena rtx 5080', 1, stoppedSearch, settings);

    expect(mockInstance.delete).not.toHaveBeenCalled();
    expect(mockInstance.generate).not.toHaveBeenCalled();
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().isProcessingPrompt).toBe(false);
  });

  it('persists a stopped draft as it is, without any refinement', async () => {
    mockInstance.generate.mockImplementationOnce(async () => {
      useLLMStore.getState().interrupt();
      return 'Here are the options:';
    });
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('what are my options?', 1, noSources, settings);

    const prompts = mockInstance.generate.mock.calls.map((call) =>
      JSON.stringify(call[0])
    );
    expect(prompts.some((prompt) => prompt.includes('started a list'))).toBe(
      false
    );
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Here are the options:'
    );
    expect(useLLMStore.getState().isGenerating).toBe(false);
  });

  it('keeps the draft when the user stops during the retry', async () => {
    mockInstance.generate
      .mockResolvedValueOnce('Sorry, I do not have the sources.')
      .mockImplementationOnce(async () => {
        useLLMStore.getState().interrupt();
        return 'The sources say';
      })
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Sorry, I do not have the sources.',
        1,
        noSources,
        settings
      );

    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).not.toBe(
      'The sources say'
    );
  });

  it('keeps the answer when only the think block loops', async () => {
    const reasoning = 'I should check every source again carefully. '.repeat(4);
    mockInstance.generate.mockResolvedValue(
      `<think>${reasoning}</think>Bilet kosztuje 150 zł.`
    );
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ile kosztuje bilet?', 1, noSources, settings);

    expect(useLLMStore.getState().generationError).toBeNull();
    const content = useLLMStore.getState().activeChatMessages.at(-1)?.content;
    expect(content).toContain('Bilet kosztuje 150 zł.');
    expect(content).toContain('</think>');
  });

  it('keeps an answer the model left inside a think block it never closed', async () => {
    mockInstance.generate.mockResolvedValue(
      '<think>Weighing the sources. The president of Ukraine is Volodymyr Zelensky.'
    );
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('who is president of Ukraine?', 1, noSources, settings);

    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toContain(
      'Volodymyr Zelensky'
    );
  });

  it('leaves an older answer alone when the turn it belongs to is gone', async () => {
    const earlierAnswer: Message = {
      id: 9,
      chatId: 1,
      role: 'assistant',
      content: 'Warszawa.',
      timestamp: 0,
    };
    mockInstance.generate.mockImplementation(async () => {
      capturedTokenCallback?.('Krakow.');
      await flushFrame();
      useLLMStore.setState({
        activeChatMessages: [
          { id: 8, chatId: 1, role: 'user', content: 'stolica?', timestamp: 0 },
          earlierAnswer,
        ],
      });
      return 'Krakow.';
    });
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('a dawna stolica?', 1, noSources, settings);

    expect(
      useLLMStore.getState().activeChatMessages.map((m) => m.content)
    ).toEqual(['stolica?', 'Warszawa.']);
  });

  it('streams into the message of its own turn, not the one before it', async () => {
    const onToken = await loadModel();
    useLLMStore.setState({
      isProcessingPrompt: false,
      isGenerating: true,
      activeChatId: 1,
      generatingForChatId: 1,
      generatingMessageLocalId: 42,
      activeChatMessages: [
        { id: 8, chatId: 1, role: 'user', content: 'stolica?', timestamp: 0 },
        {
          id: 9,
          chatId: 1,
          role: 'assistant',
          content: 'Warszawa.',
          timestamp: 0,
        },
      ] as Message[],
    });

    onToken(' Krakow.');
    await flushFrame();

    expect(
      useLLMStore.getState().activeChatMessages.map((m) => m.content)
    ).toEqual(['stolica?', 'Warszawa.']);
  });

  it('still fails the turn when the model returns nothing at all', async () => {
    mockInstance.generate.mockResolvedValue('   ');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    expect(useLLMStore.getState().generationError).toEqual({
      chatId: 1,
      message: 'Failed to generate a response.',
    });
  });

  it('recovers via the continuation nudge when the loop guard trims a list short', async () => {
    mockInstance.generate
      .mockResolvedValueOnce(
        'Oto rzeczy do zabrania:\n' +
          '1. Paszport do podróży zagranicznej.\n' +
          '2. Paszport do podróży zagranicznej.\n' +
          '3. Paszport do podróży zagranicznej.'
      )
      .mockResolvedValueOnce(
        '1. Paszport do podróży zagranicznej.\n' +
          '2. Bilet lotniczy w formie elektronicznej.\n' +
          '3. Ładowarka do telefonu komórkowego.'
      )
      .mockResolvedValue('');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    expect(mockInstance.generate).toHaveBeenCalledTimes(3);
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Oto rzeczy do zabrania:\n' +
        '1. Paszport do podróży zagranicznej.\n' +
        '2. Bilet lotniczy w formie elektronicznej.\n' +
        '3. Ładowarka do telefonu komórkowego.'
    );
  });

  it('does not update performance metrics on last message when user navigated away', async () => {
    mockInstance.generate.mockImplementation(async () => {
      useLLMStore.setState({ activeChatId: 99 });
      return 'response';
    });
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    const messages = useLLMStore.getState().activeChatMessages;
    const lastMsg = messages[messages.length - 1];
    expect(lastMsg?.timeToFirstToken).toBeUndefined();
  });
});

describe('sendChatMessage — settings hydration barrier', () => {
  const settings = { systemPrompt: 'be helpful' };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    mockInstance.generate.mockResolvedValue('response');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
  });

  it('does not read customSystemPrompt until settings have hydrated (cold-start race)', async () => {
    useSettingsStore.setState({ hasHydrated: false, customSystemPrompt: '' });

    const sendPromise = useLLMStore
      .getState()
      .sendChatMessage('ping', 1, async () => ({ context: [] }), settings);

    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(prepareMessagesForLLM).not.toHaveBeenCalled();
    expect(mockInstance.generate).not.toHaveBeenCalled();

    useSettingsStore.setState({
      hasHydrated: true,
      customSystemPrompt: 'Always end replies with BANANA',
    });

    await sendPromise;

    expect(prepareMessagesForLLM).toHaveBeenCalledTimes(1);
    expect(
      (prepareMessagesForLLM as jest.Mock).mock.calls[0][4].customSystemPrompt
    ).toBe('Always end replies with BANANA');
  });

  it('reads customSystemPrompt immediately when settings are already hydrated', async () => {
    useSettingsStore.setState({
      hasHydrated: true,
      customSystemPrompt: 'Be concise.',
    });

    await useLLMStore
      .getState()
      .sendChatMessage('hi', 1, async () => ({ context: [] }), settings);

    expect(prepareMessagesForLLM).toHaveBeenCalledTimes(1);
    expect(
      (prepareMessagesForLLM as jest.Mock).mock.calls[0][4].customSystemPrompt
    ).toBe('Be concise.');
  });
});

describe('a turn that was superseded before it settled', () => {
  const settings = { systemPrompt: 'be helpful' };

  const until = async (ready: () => boolean) => {
    for (let tick = 0; tick < 50 && !ready(); tick++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (!ready()) throw new Error('the store never reached the expected state');
  };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
  });

  it('leaves the running turn alone when an interrupted one rejects late', async () => {
    let rejectFirst!: (reason: Error) => void;
    let resolveSecond!: (answer: string) => void;
    mockInstance.generate
      .mockReturnValueOnce(
        new Promise<string>((_, reject) => {
          rejectFirst = reject;
        })
      )
      .mockReturnValueOnce(
        new Promise<string>((resolve) => {
          resolveSecond = resolve;
        })
      );

    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    const first = useLLMStore
      .getState()
      .sendChatMessage('question in chat one', 1, noSources, settings);
    await until(() => mockInstance.generate.mock.calls.length === 1);

    useLLMStore.getState().interrupt();

    const second = useLLMStore
      .getState()
      .sendChatMessage('question in chat two', 2, noSources, settings);
    rejectFirst(new Error('interrupted'));
    await until(() => mockInstance.generate.mock.calls.length === 2);
    expect(useLLMStore.getState().generatingForChatId).toBe(2);

    await first;

    expect(useLLMStore.getState().generatingForChatId).toBe(2);
    expect(useLLMStore.getState().isGenerating).toBe(true);
    expect(useLLMStore.getState().generationError).toBeNull();

    resolveSecond('The answer for chat two.');
    await second;
  });
});

describe('sendEventMessage', () => {
  it('appends event message to activeChatMessages', async () => {
    mockPersistMessage.mockResolvedValue(77);
    useLLMStore.setState({ db: mockDb, activeChatMessages: [] });

    await useLLMStore.getState().sendEventMessage(1, 'Source deleted');

    const messages = useLLMStore.getState().activeChatMessages;
    expect(messages).toHaveLength(1);
    expect(messages[0].role).toBe('event');
    expect(messages[0].content).toBe('Source deleted');
    expect(messages[0].id).toBe(77);
  });

  it('does nothing when db is not set', async () => {
    useLLMStore.setState({ db: null });
    await useLLMStore.getState().sendEventMessage(1, 'test');
    expect(mockPersistMessage).not.toHaveBeenCalled();
  });
});

describe('setActiveChatId', () => {
  it('drops the previous chat’s live trace when another chat is opened, so the saved trace is rebuilt from the database (S8.11)', async () => {
    useWebSearchStore.setState({
      isSearchingWeb: false,
      webSearchTrace: [
        { id: 1, type: 'found', url: 'https://a.com/x', host: 'a.com' },
      ],
    });
    mockGetChatMessages.mockResolvedValue([]);
    useLLMStore.setState({ db: mockDb, activeChatId: 4 });

    await useLLMStore.getState().setActiveChatId(5);

    expect(useWebSearchStore.getState().webSearchTrace).toEqual([]);
  });

  it('keeps the trace of a search that is still running when chats are switched', async () => {
    const running = [
      { id: 1, type: 'searching' as const, query: 'kurs bitcoin' },
    ];
    useWebSearchStore.setState({
      isSearchingWeb: true,
      webSearchTrace: running,
    });
    mockGetChatMessages.mockResolvedValue([]);
    useLLMStore.setState({ db: mockDb, activeChatId: 4 });

    await useLLMStore.getState().setActiveChatId(5);

    expect(useWebSearchStore.getState().webSearchTrace).toEqual(running);
    useWebSearchStore.setState({ isSearchingWeb: false, webSearchTrace: [] });
  });

  it('loads messages for the given chat id', async () => {
    const messages = [
      { id: 1, chatId: 5, role: 'user', content: 'hi', timestamp: 0 },
    ];
    mockGetChatMessages.mockResolvedValue(messages);
    useLLMStore.setState({ db: mockDb });

    await useLLMStore.getState().setActiveChatId(5);

    expect(useLLMStore.getState().activeChatId).toBe(5);
    expect(useLLMStore.getState().activeChatMessages).toEqual(messages);
  });

  it('shows everything streamed so far when the user comes back to the chat that is still answering (Pixel: drawer → New chat → back)', async () => {
    const onToken = await loadModel();
    mockPersistMessage.mockResolvedValue(7);
    let finish!: (text: string) => void;
    mockInstance.generate.mockImplementationOnce(
      () => new Promise<string>((resolve) => (finish = resolve))
    );
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
    const turn = useLLMStore
      .getState()
      .sendChatMessage('Czy jest tam jedzenie vege?', 1, noSources, {
        systemPrompt: '',
      });
    while (mockInstance.generate.mock.calls.length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    onToken('Tak, ');
    await flushFrame();

    mockGetChatMessages.mockResolvedValue([]);
    await useLLMStore.getState().setActiveChatId(null);
    onToken('jest opcja wege.');
    await flushFrame();
    mockGetChatMessages.mockResolvedValue([
      {
        id: 7,
        chatId: 1,
        role: 'user',
        content: 'Czy jest tam jedzenie vege?',
        timestamp: 0,
      },
    ]);
    await useLLMStore.getState().setActiveChatId(1);

    expect(useLLMStore.getState().activeChatMessages.at(-1)).toMatchObject({
      role: 'assistant',
      content: 'Tak, jest opcja wege.',
    });
    finish('Tak, jest opcja wege.');
    await turn;
  });

  it('does not lend one chat’s digest to another chat’s prompt (Pixel: coffee summary in a weather search)', async () => {
    mockGetChatMessages.mockResolvedValue([]);
    (chatRepository.getChatDigest as jest.Mock).mockResolvedValueOnce(
      'Rozmowa o parzeniu kawy w kawiarce.'
    );
    useLLMStore.setState({ db: mockDb });
    await useLLMStore.getState().setActiveChatId(4);
    expect(useLLMStore.getState().activeChatDigest).toBe(
      'Rozmowa o parzeniu kawy w kawiarce.'
    );

    await loadModel();
    mockPersistMessage.mockResolvedValue(7);
    mockInstance.generate.mockResolvedValue('Jutro 28 stopni.');
    useLLMStore.setState({ activeChatId: 9, activeChatMessages: [] });
    await useLLMStore
      .getState()
      .sendChatMessage('a jutro?', 9, noSources, { systemPrompt: '' });

    const promptOptions = (prepareMessagesForLLM as jest.Mock).mock.calls.at(
      -1
    )![4];
    expect(promptOptions.digest).toBeUndefined();
  });

  it('clears messages when called with null', async () => {
    useLLMStore.setState({
      db: mockDb,
      activeChatId: 5,
      activeChatMessages: [
        { id: 1, chatId: 5, role: 'user', content: 'hi', timestamp: 0 },
      ],
    });

    await useLLMStore.getState().setActiveChatId(null);

    expect(useLLMStore.getState().activeChatId).toBeNull();
    expect(useLLMStore.getState().activeChatMessages).toEqual([]);
  });

  it('keeps the optimistic messages of the chat it is generating for', async () => {
    const optimistic = [
      { id: -1, chatId: 5, role: 'user' as const, content: 'hi', timestamp: 0 },
    ];
    mockGetChatMessages.mockResolvedValue([]);
    useLLMStore.setState({
      db: mockDb,
      generatingForChatId: 5,
      activeChatMessages: optimistic,
    });

    await useLLMStore.getState().setActiveChatId(5);

    expect(mockGetChatMessages).not.toHaveBeenCalled();
    expect(useLLMStore.getState().activeChatMessages).toEqual(optimistic);
  });

  it('reloads a generating chat whose messages were cleared, and re-arms a reply row', async () => {
    const persisted = [
      { id: 1, chatId: 5, role: 'user' as const, content: 'hi', timestamp: 0 },
    ];
    mockGetChatMessages.mockResolvedValue(persisted);
    useLLMStore.setState({
      db: mockDb,
      model: baseModel,
      generatingForChatId: 5,
      activeChatMessages: [],
    });

    await useLLMStore.getState().setActiveChatId(5);

    const messages = useLLMStore.getState().activeChatMessages;
    expect(messages).toHaveLength(2);
    expect(messages[0]).toEqual(persisted[0]);
    expect(messages[1]).toMatchObject({ role: 'assistant', content: '' });
  });
});

describe('refreshActiveChatMessages', () => {
  it('reloads messages for the active chat', async () => {
    const fresh = [
      { id: 9, chatId: 3, role: 'assistant', content: 'updated', timestamp: 0 },
    ];
    mockGetChatMessages.mockResolvedValue(fresh);
    useLLMStore.setState({ db: mockDb, activeChatId: 3 });

    await useLLMStore.getState().refreshActiveChatMessages();

    expect(useLLMStore.getState().activeChatMessages).toEqual(fresh);
  });

  it('does nothing when activeChatId is null', async () => {
    useLLMStore.setState({ db: mockDb, activeChatId: null });
    await useLLMStore.getState().refreshActiveChatMessages();
    expect(mockGetChatMessages).not.toHaveBeenCalled();
  });
});

describe('sendChatMessage imagePath', () => {
  const settings = { systemPrompt: '' };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    mockGetChatMessages.mockResolvedValue([]);
    useLLMStore.setState({
      model: {
        ...baseModel,
        modelName: 'LFM VL',
        vision: true,
        featured: true,
      } as Model,
      activeChatId: 1,
      activeChatMessages: [],
    });
  });

  it('passes imagePath to persistMessage for user message when provided', async () => {
    await useLLMStore
      .getState()
      .sendChatMessage(
        'What is this?',
        1,
        noSources,
        settings,
        '/local/image.jpg'
      );

    expect(mockPersistMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ imagePath: '/local/image.jpg', role: 'user' })
    );
  });

  it('passes undefined imagePath to persistMessage when not provided', async () => {
    await useLLMStore
      .getState()
      .sendChatMessage('Hello', 1, noSources, settings);

    expect(mockPersistMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ role: 'user' })
    );
    const userMessageCall = mockPersistMessage.mock.calls.find(
      (call) => call[1].role === 'user'
    );
    expect(userMessageCall[1].imagePath).toBeUndefined();
  });

  it('passes mediaPath to llmInstance.generate when imagePath is provided', async () => {
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'user', content: 'What is this?', mediaPath: '/local/image.jpg' },
    ]);

    await useLLMStore
      .getState()
      .sendChatMessage(
        'What is this?',
        1,
        noSources,
        settings,
        '/local/image.jpg'
      );

    expect(mockInstance.generate).toHaveBeenCalledTimes(1);
    const calledMessages = mockInstance.generate.mock.calls[0][0];
    expect(calledMessages[calledMessages.length - 1]).toMatchObject({
      role: 'user',
      mediaPath: '/local/image.jpg',
    });
  });

  it('keeps the question the user typed with an image', async () => {
    (prepareMessagesForLLM as jest.Mock).mockReturnValueOnce([
      { role: 'user', content: 'What is this?', mediaPath: '/local/image.jpg' },
    ]);

    await useLLMStore
      .getState()
      .sendChatMessage(
        'What is this?',
        1,
        noSources,
        settings,
        '/local/image.jpg'
      );

    const calledMessages = mockInstance.generate.mock.calls[0][0];
    expect(calledMessages[calledMessages.length - 1].content).toBe(
      'What is this?'
    );
  });
});

// ─── runBenchmark ─────────────────────────────────────────────────────────────

describe('runBenchmark', () => {
  const streamMeasurableRun = (tokenCallback: (token: string) => void) => {
    let now = 0;
    jest.spyOn(performance, 'now').mockImplementation(() => (now += 50));
    mockInstance.getGeneratedTokenCount.mockReturnValue(50);
    mockInstance.generate.mockImplementation(async () => {
      await flushFrame();
      tokenCallback('tok');
      await flushFrame();
      return 'output text';
    });
  };

  it('returns undefined and resets flags when no llmInstance is loaded', async () => {
    // Don't call loadModel — llmInstance is null from module reset
    useLLMStore.setState({ model: null });

    const result = await useLLMStore.getState().runBenchmark();

    expect(result).toBeUndefined();
    expect(useLLMStore.getState().isGenerating).toBe(false);
    expect(useLLMStore.getState().isBenchmarking).toBe(false);
  });

  it('measures a template-thinking model with reasoning switched off', async () => {
    await loadModel();
    let flagsAtGenerate: unknown;
    mockInstance.generate.mockImplementation(async () => {
      flagsAtGenerate =
        mockInstance.setChatTemplateFlags.mock.calls.at(-1)?.[0];
      return 'benchmark result';
    });
    useLLMStore.setState({
      model: {
        ...baseModel,
        modelName: 'LFM 3 - 1.7B',
        family: 'LFM 3',
        thinking: true,
      },
    });

    await useLLMStore.getState().runBenchmark();

    expect(flagsAtGenerate).toEqual({ enable_thinking: false });
  });

  it('sets isGenerating and isBenchmarking flags while running', async () => {
    await loadModel();
    let wasGenerating = false;
    let wasBenchmarking = false;

    mockInstance.generate.mockImplementation(async () => {
      wasGenerating = useLLMStore.getState().isGenerating;
      wasBenchmarking = useLLMStore.getState().isBenchmarking;
      return 'benchmark result';
    });
    useLLMStore.setState({ model: baseModel });

    await useLLMStore.getState().runBenchmark();

    expect(wasGenerating).toBe(true);
    expect(wasBenchmarking).toBe(true);
    expect(useLLMStore.getState().isGenerating).toBe(false);
    expect(useLLMStore.getState().isBenchmarking).toBe(false);
  });

  it('returns performance metrics on success', async () => {
    const tokenCallback = await loadModel();
    let now = 0;
    jest.spyOn(performance, 'now').mockImplementation(() => (now += 50));
    mockInstance.generate.mockImplementation(async () => {
      await flushFrame();
      tokenCallback('tok');
      await flushFrame();
      return 'output text';
    });
    mockInstance.getGeneratedTokenCount.mockReturnValue(50);
    useLLMStore.setState({ model: baseModel });

    const result = await useLLMStore.getState().runBenchmark();

    expect(result).toMatchObject({
      totalTime: expect.any(Number),
      timeToFirstToken: expect.any(Number),
      tokensPerSecond: expect.any(Number),
      tokensGenerated: 50,
      peakMemory: expect.any(Number),
    });
  });

  it('resets flags even when generate throws', async () => {
    await loadModel();
    mockInstance.generate.mockRejectedValue(new Error('OOM'));
    useLLMStore.setState({ model: baseModel });

    await useLLMStore.getState().runBenchmark();

    expect(useLLMStore.getState().isGenerating).toBe(false);
    expect(useLLMStore.getState().isBenchmarking).toBe(false);
  });

  it('reports the highest footprint the run reached', async () => {
    streamMeasurableRun(await loadModel());
    useLLMStore.setState({ model: baseModel });
    memoryProbe.available = true;
    memoryProbe.samples = [1_000_000_000, 5_000_000_000];

    const result = await useLLMStore.getState().runBenchmark();

    expect(result?.peakMemory).toBe(5_000_000_000);
  });

  it('takes its first sample without waiting for the sampling interval', async () => {
    streamMeasurableRun(await loadModel());
    useLLMStore.setState({ model: baseModel });
    memoryProbe.available = true;
    memoryProbe.samples = [1_234_000_000];

    const result = await useLLMStore.getState().runBenchmark();

    expect(result?.peakMemory).toBe(1_234_000_000);
  });

  it('reports nothing when the device has no footprint probe', async () => {
    streamMeasurableRun(await loadModel());
    useLLMStore.setState({ model: baseModel });
    memoryProbe.available = false;
    memoryProbe.samples = [9_000_000_000];

    const result = await useLLMStore.getState().runBenchmark();

    expect(result?.peakMemory).toBe(0);
  });

  it('stops every run at the same token budget so runs can be compared', async () => {
    await loadModel();
    useLLMStore.setState({ model: baseModel });

    let emitted = 0;
    let interruptedAt = 0;
    mockInstance.interrupt.mockImplementation(() => {
      if (interruptedAt === 0) interruptedAt = emitted;
    });
    mockInstance.getGeneratedTokenCount.mockImplementation(() => emitted);
    mockInstance.generate.mockImplementation(async () => {
      for (let i = 0; i < 40; i++) {
        emitted += 4;
        capturedTokenCallback!('four tokens worth');
      }
      return 'out';
    });

    await useLLMStore.getState().runBenchmark();

    expect(interruptedAt).toBe(128);
  });

  it('pins sampling for the run and hands the model back its own config', async () => {
    await loadModel();
    useLLMStore.setState({ model: baseModel });
    mockInstance.generate.mockResolvedValue('out');
    mockInstance.configure.mockClear();

    await useLLMStore.getState().runBenchmark();

    const [pinned] = mockInstance.configure.mock.calls[0]!;
    expect(pinned.generationConfig).toMatchObject({ temperature: 0.01 });
    const [restored] = mockInstance.configure.mock.calls.at(-1)!;
    expect(restored.generationConfig).not.toMatchObject({ temperature: 0.01 });
  });

  it('does not carry the token budget into an ordinary chat turn', async () => {
    await loadModel();
    useLLMStore.setState({ model: baseModel });
    mockInstance.generate.mockResolvedValue('out');
    await useLLMStore.getState().runBenchmark();

    mockInstance.interrupt.mockClear();
    mockInstance.getGeneratedTokenCount.mockReturnValue(9999);
    useLLMStore.setState({ isGenerating: true, isProcessingPrompt: false });
    for (let i = 0; i < 148; i++) capturedTokenCallback!(`word${i} `);

    expect(mockInstance.interrupt).not.toHaveBeenCalled();
  });

  it('stops a chat turn that falls into a repetition loop', async () => {
    await loadModel();
    useLLMStore.setState({ model: baseModel });
    mockInstance.interrupt.mockClear();
    useLLMStore.setState({ isGenerating: true, isProcessingPrompt: false });
    for (let i = 0; i < 120; i++) capturedTokenCallback!('C, ');

    expect(mockInstance.interrupt).toHaveBeenCalled();
  });

  it('tracks a fresh first token on every run without stale carry-over', async () => {
    await loadModel();
    useLLMStore.setState({ model: baseModel });

    // The RN jest preset aliases performance.now to Date.now (1 ms resolution),
    // so on a fast machine startTime and the first token can share a millisecond
    // and the measured delta collapses to 0. Advance a virtual clock instead.
    let now = 0;
    jest.spyOn(performance, 'now').mockImplementation(() => (now += 50));

    mockInstance.generate.mockImplementation(async () => {
      await flushFrame();
      capturedTokenCallback!('tok');
      await flushFrame();
      return 'out';
    });

    const first = await useLLMStore.getState().runBenchmark();
    const second = await useLLMStore.getState().runBenchmark();

    expect(first?.timeToFirstToken).toBeGreaterThan(0);
    expect(second?.timeToFirstToken).toBeGreaterThan(0);
  });
});

describe('what retrieval cost is kept with the answer it paid for', () => {
  const settings = { systemPrompt: 'be helpful' };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    mockInstance.generate.mockResolvedValue('The answer is 42.');
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
  });

  const assistantWrite = () =>
    mockPersistMessage.mock.calls
      .filter((call) => call[1]?.role === 'assistant')
      .at(-1)![1];

  it('stores the stats the source build reported', async () => {
    const withStats = async () => ({
      context: ['a chunk'],
      sourceDocuments: [],
      preferredSourceDocuments: [],
      retrievalStats: {
        rag: { ms: 412, chunks: 6 },
        web: { ms: 8420, sources: 5, read: 3, queries: 2 },
      },
    });

    await useLLMStore
      .getState()
      .sendChatMessage('what does the report say?', 1, withStats, settings);

    expect(assistantWrite().retrievalStats).toEqual({
      rag: { ms: 412, chunks: 6 },
      web: { ms: 8420, sources: 5, read: 3, queries: 2 },
    });
  });

  it('leaves the stats off a turn that retrieved nothing', async () => {
    await useLLMStore
      .getState()
      .sendChatMessage('what does the report say?', 1, noSources, settings);

    expect(assistantWrite().retrievalStats).toBeUndefined();
  });
});

describe('a model picked just before sending must be the one that answers', () => {
  const settings = { systemPrompt: 'be helpful' };
  const otherModel = { ...baseModel, id: 2, modelName: 'Second LLM' };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    mockInstance.generate.mockResolvedValue('The answer is 42.');
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
  });

  it('stamps the reply with the newly selected model, not the previous one', async () => {
    useLLMStore.getState().loadModel(otherModel);

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    const assistantWrites = mockPersistMessage.mock.calls.filter(
      (call) => call[1]?.role === 'assistant'
    );
    expect(assistantWrites.length).toBeGreaterThan(0);
    expect(assistantWrites.at(-1)![1].modelName).toBe('Second LLM');
  });

  it('builds the sources for the newly selected model, not the previous one', async () => {
    const buildSources = jest.fn(noSources);
    useLLMStore.getState().loadModel(otherModel);

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, buildSources, settings);

    expect(buildSources).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ modelName: 'Second LLM' })
    );
  });

  it('leaves the store on the newly selected model after the turn', async () => {
    useLLMStore.getState().loadModel(otherModel);

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    expect(useLLMStore.getState().model?.modelName).toBe('Second LLM');
  });
});

describe('the context size a turn was planned with', () => {
  const settings = { systemPrompt: 'be helpful' };
  const STANDARD_WINDOW_TOKENS = 2048;

  beforeEach(async () => {
    await loadModel();
    rememberModelContextCapacity(baseModel.id, 8192);
    mockPersistMessage.mockResolvedValue(42);
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
  });

  afterEach(() => {
    forgetModelContextCapacities();
    useSettingsStore.setState({ conversationMemory: 'auto' });
  });

  const answerLimitOf = (call: number): number | undefined =>
    (mockInstance.generate.mock.calls[call]?.[1] as { maxNewTokens?: number })
      ?.maxNewTokens;

  it('sizes the answer by the level the turn was planned with, not one picked mid-turn', async () => {
    mockInstance.generate.mockResolvedValue('The answer is 42.');
    const plannedOnAuto = async () => {
      useSettingsStore.setState({ conversationMemory: 'low' });
      return { ...(await noSources()), conversationMemory: 'auto' as const };
    };

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, plannedOnAuto, settings);

    expect(answerLimitOf(0)).toBeGreaterThan(STANDARD_WINDOW_TOKENS);
  });

  it('does not cap a continuation of an answer without sources at the grounded limit', async () => {
    mockInstance.generate
      .mockResolvedValueOnce('Oto co warto zabrać:')
      .mockResolvedValueOnce('- Paszport\n- Bilet lotniczy')
      .mockResolvedValue('');

    await useLLMStore
      .getState()
      .sendChatMessage('co zabrać do samolotu?', 1, noSources, settings);

    expect(answerLimitOf(1)).toBeGreaterThan(GROUNDED_ANSWER_TOKEN_LIMIT);
  });
});

describe('one turn at a time (S20 FE: sends lost or doubled while a turn was still open)', () => {
  const settings = { systemPrompt: 'be helpful' };
  const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    mockInstance.generate.mockResolvedValue('The answer is 42.');
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
  });

  it('refuses a second send while the first turn is still answering', async () => {
    let finish!: (text: string) => void;
    mockInstance.generate.mockImplementationOnce(
      () => new Promise<string>((resolve) => (finish = resolve))
    );

    const first = useLLMStore
      .getState()
      .sendChatMessage('first', 1, noSources, settings);
    while (mockInstance.generate.mock.calls.length === 0) await nextTick();

    const second = await useLLMStore
      .getState()
      .sendChatMessage('second', 1, noSources, settings);
    finish('done');

    expect(second).toBe(false);
    expect(await first).toBe(true);
    expect(
      useLLMStore.getState().activeChatMessages.map((m) => m.content)
    ).toEqual(['first', 'done']);
  });

  it('shows the message and the stop state while a model switch is still loading', async () => {
    let releaseLoad!: () => void;
    mockLLMEngine.load.mockImplementationOnce(async (_sources, onToken) => {
      capturedTokenCallback = onToken;
      await new Promise<void>((resolve) => (releaseLoad = resolve));
      return mockInstance as unknown as LLMEngine;
    });
    const otherModel = { ...baseModel, id: 2, modelName: 'Second LLM' };
    useLLMStore.getState().loadModel(otherModel);
    await nextTick();

    const turn = useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);
    await nextTick();

    expect(
      useLLMStore.getState().activeChatMessages.map((m) => m.role)
    ).toEqual(['user', 'assistant']);
    expect(useLLMStore.getState().isProcessingPrompt).toBe(true);

    releaseLoad();
    expect(await turn).toBe(true);
    const assistantWrites = mockPersistMessage.mock.calls.filter(
      (call) => call[1]?.role === 'assistant'
    );
    expect(assistantWrites.at(-1)![1].modelName).toBe('Second LLM');
  });

  it('loads an already downloaded model without asking the network', async () => {
    const NetInfo = require('@react-native-community/netinfo').default;
    NetInfo.fetch.mockClear();
    const loads = mockLLMEngine.load.mock.calls.length;

    await useLLMStore.getState().loadModel({ ...baseModel, id: 3 });

    expect(NetInfo.fetch).not.toHaveBeenCalled();
    expect(mockLLMEngine.load.mock.calls.length).toBe(loads + 1);
  });

  it('still refuses a model that is not on the device while offline', async () => {
    const NetInfo = require('@react-native-community/netinfo').default;
    NetInfo.fetch.mockResolvedValueOnce({ isConnected: false });
    const loads = mockLLMEngine.load.mock.calls.length;

    await useLLMStore
      .getState()
      .loadModel({ ...baseModel, id: 3, isDownloaded: false });

    expect(mockLLMEngine.load.mock.calls.length).toBe(loads);
  });

  it('keeps the model loaded when the answer came back empty', async () => {
    mockInstance.generate.mockResolvedValue('');

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);

    expect(mockInstance.delete).not.toHaveBeenCalled();
    expect(useLLMStore.getState().generationError?.message).toBe(
      'Failed to generate a response.'
    );
  });

  it('does not call a stop the user asked for a failure, even with nothing outside the think block', async () => {
    const thinkingOnly = '<think>weighing the options';
    mockInstance.generate.mockImplementationOnce(async () => {
      capturedTokenCallback!(thinkingOnly);
      await flushFrame();
      useLLMStore.setState({ isGenerating: false, isProcessingPrompt: false });
      return thinkingOnly;
    });

    await useLLMStore
      .getState()
      .sendChatMessage('write a long essay', 1, noSources, settings);

    expect(useLLMStore.getState().generationError).toBeNull();
  });

  it('drops the bubble when the model only looped inside an unterminated think block (iPhone SE)', async () => {
    const looped = '<think>cząstek cząstek cząstek cząstek cząstek';
    mockInstance.generate.mockImplementationOnce(async () => {
      capturedTokenCallback!(looped);
      await flushFrame();
      return looped;
    });

    await useLLMStore
      .getState()
      .sendChatMessage('Wyjaśnij fotosyntezę.', 1, noSources, settings);

    expect(
      useLLMStore.getState().activeChatMessages.map((m) => m.role)
    ).toEqual(['user']);
    expect(useLLMStore.getState().generationError?.message).toBe(
      'Failed to generate a response.'
    );
    expect(mockInstance.delete).not.toHaveBeenCalled();
  });

  it('does not let a stump left by Stop become the conversation topic', async () => {
    const setDigest = chatRepository.setChatDigest as jest.Mock;
    setDigest.mockClear();
    mockInstance.generate.mockImplementationOnce(async () => {
      useLLMStore.getState().interrupt();
      return 'Cześć.';
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Wybieram się na weekend do Zakopanego, zaplanuj wyjazd.',
        1,
        noSources,
        settings
      );

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(setDigest).not.toHaveBeenCalled();
  });

  it('summarizes a turn that finished on its own', async () => {
    const setDigest = chatRepository.setChatDigest as jest.Mock;
    setDigest.mockClear();

    await useLLMStore
      .getState()
      .sendChatMessage('ping', 1, noSources, settings);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(setDigest).toHaveBeenCalled();
  });

  it('skips the refining pass when the first answer already used up the time budget', async () => {
    let now = 0;
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    const wrongLanguage =
      "Kazimierz Wielki (1310–1370) Polska'nın en son piastıydı. İşte maddeler:";
    mockInstance.generate.mockImplementationOnce(async () => {
      now = 50_000;
      return wrongLanguage;
    });

    await useLLMStore
      .getState()
      .sendChatMessage(
        'Kim był Kazimierz Wielki i czego dokonał?',
        1,
        noSources,
        settings
      );

    const nudges = mockInstance.generate.mock.calls.filter((call) =>
      (call[0] as { content: string }[]).some(
        (message) =>
          typeof message.content === 'string' &&
          message.content.includes('written in the wrong language')
      )
    );
    expect(nudges).toHaveLength(0);
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      wrongLanguage
    );
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('over its time budget')
    );
  });
});

describe('one generation at a time on the shared native runner', () => {
  const settings = { systemPrompt: 'be helpful' };

  const within50Ticks = async (ready: () => boolean) => {
    for (let tick = 0; tick < 50 && !ready(); tick++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return ready();
  };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
  });

  it('holds a chat turn back until a utility call has released the model', async () => {
    let releasePlanner!: (answer: string) => void;
    mockInstance.generate.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        releasePlanner = resolve;
      })
    );

    const planning = useLLMStore
      .getState()
      .generateUtility([{ role: 'user', content: 'plan' }]);
    expect(
      await within50Ticks(() => mockInstance.generate.mock.calls.length === 1)
    ).toBe(true);

    mockInstance.generate.mockResolvedValue('The answer.');
    const turn = useLLMStore
      .getState()
      .sendChatMessage('question', 1, noSources, settings);

    expect(
      await within50Ticks(() => mockInstance.generate.mock.calls.length > 1)
    ).toBe(false);

    releasePlanner('');
    await planning;
    await turn;
    expect(mockInstance.generate.mock.calls.length).toBeGreaterThan(1);
  });

  it('does not delete a model that is still generating', async () => {
    let finish!: (answer: string) => void;
    mockInstance.generate.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        finish = resolve;
      })
    );

    const turn = useLLMStore
      .getState()
      .sendChatMessage('question', 1, noSources, settings);
    expect(
      await within50Ticks(() => mockInstance.generate.mock.calls.length === 1)
    ).toBe(true);

    const switching = useLLMStore
      .getState()
      .loadModel({ ...baseModel, id: 2, modelName: 'Other LLM' });

    expect(
      await within50Ticks(() => mockInstance.delete.mock.calls.length > 0)
    ).toBe(false);
    expect(mockInstance.interrupt).toHaveBeenCalled();

    finish('The answer.');
    await turn;
    await switching;
    expect(mockInstance.delete).toHaveBeenCalled();
  });
});

// ─── the busy-model wait has a limit ──────────────────────────────────────────

describe('sendChatMessage when the model never goes idle', () => {
  const settings = { systemPrompt: 'be helpful' };

  it('gives up instead of waiting forever', async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    mockGetChatMessages.mockResolvedValue([]);
    useLLMStore.setState({ model: baseModel, activeChatId: 1 });
    mockInstance.generate.mockResolvedValue('should never be reached');

    const startedAt = Date.now();
    let elapsed = 0;
    jest.spyOn(Date, 'now').mockImplementation(() => {
      elapsed += 5000;
      return startedAt + elapsed;
    });

    useLLMStore.setState({ isLoading: true });

    await useLLMStore.getState().sendChatMessage('hi', 1, noSources, settings);

    expect(mockInstance.generate).not.toHaveBeenCalled();
    expect(useLLMStore.getState().generationError).not.toBeNull();
  }, 15000);
});

// ─── interrupted turns ────────────────────────────────────────────────────────

describe('a turn abandoned before its first token', () => {
  const settings = { systemPrompt: 'be helpful' };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    mockGetChatMessages.mockResolvedValue([]);
    useLLMStore.setState({ model: baseModel, activeChatId: 1 });
  });

  const runAbandonedTurn = async (tokensAfterAbandon: number) => {
    mockInstance.interrupt.mockClear();
    mockInstance.generate.mockImplementation(async () => {
      await flushFrame();
      useLLMStore.getState().interrupt();
      await flushFrame();
      for (let i = 0; i < tokensAfterAbandon; i++) {
        capturedTokenCallback!('tok');
        await flushFrame();
      }
      return 'Sure, here we go';
    });
    mockInstance.getGeneratedTokenCount.mockReturnValue(2);

    await useLLMStore.getState().sendChatMessage('hi', 1, noSources, settings);

    return mockInstance.interrupt.mock.calls.length;
  };

  it('does not ask the runtime to stop again for every token it keeps delivering', async () => {
    const withFewTokens = await runAbandonedTurn(6);
    const withManyTokens = await runAbandonedTurn(40);

    expect(withManyTokens).toBe(withFewTokens);
  });

  it('keeps streaming when the abandon happens after the first token landed', async () => {
    mockInstance.generate.mockImplementation(async () => {
      await flushFrame();
      capturedTokenCallback!('Sure');
      await flushFrame();
      useLLMStore.getState().interrupt();
      await flushFrame();
      for (let i = 0; i < 10; i++) {
        capturedTokenCallback!('tok');
        await flushFrame();
      }
      return 'Sure, here we go';
    });
    mockInstance.getGeneratedTokenCount.mockReturnValue(11);

    await useLLMStore.getState().sendChatMessage('hi', 1, noSources, settings);

    expect(useLLMStore.getState().performance.tokenCount).toBe(11);
  });
});

describe('runBenchmark when a turn is cut short', () => {
  it('reports no result rather than a zero that would drag an average down', async () => {
    const tokenCallback = await loadModel();
    useLLMStore.setState({ model: baseModel });

    mockInstance.generate.mockImplementation(async () => {
      await flushFrame();
      useLLMStore.getState().interrupt();
      await flushFrame();
      tokenCallback('tok');
      await flushFrame();
      return 'cut short';
    });
    mockInstance.getGeneratedTokenCount.mockReturnValue(2);

    const result = await useLLMStore.getState().runBenchmark();

    expect(result).toBeUndefined();
  });
});

describe('a turn cut short while the app is in the background', () => {
  const settings = { systemPrompt: 'be helpful' };

  const until = async (ready: () => boolean) => {
    for (let tick = 0; tick < 50 && !ready(); tick++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (!ready()) throw new Error('the store never reached the expected state');
  };

  const assistantAnswers = () =>
    useLLMStore
      .getState()
      .activeChatMessages.filter((message) => message.role === 'assistant')
      .map((message) => message.content);

  const generateFailingAfter = (partial: string) => {
    let fail!: (reason: Error) => void;
    mockInstance.generate.mockImplementationOnce(async () => {
      capturedTokenCallback!(partial);
      await flushFrame();
      await new Promise<never>((_, reject) => {
        fail = reject;
      });
    });
    return () => fail(new Error('GPU work refused in the background'));
  };

  beforeEach(async () => {
    useLLMStore.getState().appReturnedToForeground();
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });
  });

  it('holds the turn instead of reporting a failure nobody is there to read', async () => {
    const failGeneration = generateFailingAfter('Machine learning is');

    const turn = useLLMStore
      .getState()
      .sendChatMessage('explain ML', 1, noSources, settings);
    await until(() => assistantAnswers()[0] === 'Machine learning is');
    useLLMStore.getState().appLeftForeground();
    failGeneration();
    await turn;

    expect(useLLMStore.getState().generationError).toBeNull();
    expect(useLLMStore.getState().isGenerating).toBe(false);
    expect(useLLMStore.getState().retryArmedForChatId).toBe(1);
  });

  it('answers the question again when the app comes back, in place of the cut answer', async () => {
    const failGeneration = generateFailingAfter('Machine learning is');
    mockInstance.generate
      .mockResolvedValueOnce(WARMUP_REPLY)
      .mockResolvedValueOnce('Machine learning is a field.');

    const turn = useLLMStore
      .getState()
      .sendChatMessage('explain ML', 1, noSources, settings);
    await until(() => assistantAnswers()[0] === 'Machine learning is');
    useLLMStore.getState().appLeftForeground();
    failGeneration();
    await turn;

    useLLMStore.getState().appReturnedToForeground();
    await until(() => assistantAnswers()[0] === 'Machine learning is a field.');

    expect(assistantAnswers()).toEqual(['Machine learning is a field.']);
    expect(useLLMStore.getState().generationError).toBeNull();
    expect(
      mockPersistMessage.mock.calls.filter(
        ([, message]) => message.role === 'user'
      )
    ).toHaveLength(1);
  });

  it('resumes at once when the failure only surfaces after the app is back', async () => {
    const failGeneration = generateFailingAfter('Machine learning is');
    mockInstance.generate
      .mockResolvedValueOnce(WARMUP_REPLY)
      .mockResolvedValueOnce('Machine learning is a field.');

    const turn = useLLMStore
      .getState()
      .sendChatMessage('explain ML', 1, noSources, settings);
    await until(() => assistantAnswers()[0] === 'Machine learning is');
    useLLMStore.getState().appLeftForeground();
    useLLMStore.getState().appReturnedToForeground();
    failGeneration();
    await turn;

    await until(() => assistantAnswers()[0] === 'Machine learning is a field.');
    expect(useLLMStore.getState().generationError).toBeNull();
  });

  it('says so when the resumed turn fails with the app in front', async () => {
    const failGeneration = generateFailingAfter('Machine learning is');
    mockInstance.generate.mockRejectedValue(new Error('out of memory'));

    const turn = useLLMStore
      .getState()
      .sendChatMessage('explain ML', 1, noSources, settings);
    await until(() => assistantAnswers()[0] === 'Machine learning is');
    useLLMStore.getState().appLeftForeground();
    failGeneration();
    await turn;

    useLLMStore.getState().appReturnedToForeground();
    await until(() => useLLMStore.getState().generationError !== null);

    expect(useLLMStore.getState().generationError).toEqual({
      chatId: 1,
      message: 'Failed to generate a response.',
    });
  });

  it('leaves a turn that finished in the background alone', async () => {
    mockInstance.generate.mockResolvedValueOnce('Machine learning is a field.');

    await useLLMStore
      .getState()
      .sendChatMessage('explain ML', 1, noSources, settings);
    await flushFrame();
    const callsBeforeLeaving = mockInstance.generate.mock.calls.length;
    useLLMStore.getState().appLeftForeground();
    useLLMStore.getState().appReturnedToForeground();
    await flushFrame();

    expect(mockInstance.generate).toHaveBeenCalledTimes(callsBeforeLeaving);
    expect(assistantAnswers()).toEqual(['Machine learning is a field.']);
  });

  it('does not resume into a chat the user has left', async () => {
    const failGeneration = generateFailingAfter('Machine learning is');

    const turn = useLLMStore
      .getState()
      .sendChatMessage('explain ML', 1, noSources, settings);
    await until(() => assistantAnswers()[0] === 'Machine learning is');
    useLLMStore.getState().appLeftForeground();
    failGeneration();
    await turn;
    useLLMStore.setState({ activeChatId: 2, activeChatMessages: [] });

    useLLMStore.getState().appReturnedToForeground();
    await flushFrame();

    expect(mockInstance.generate).toHaveBeenCalledTimes(1);
  });
});

describe('retrying a turn that failed part-way through its answer', () => {
  const settings = { systemPrompt: 'be helpful' };

  it('replaces the cut answer instead of writing a second one under it', async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    mockInstance.generate
      .mockImplementationOnce(async () => {
        capturedTokenCallback!('Machine learning is');
        await flushFrame();
        throw new Error('out of memory');
      })
      .mockResolvedValueOnce('Machine learning is a field.');
    useLLMStore.setState({
      model: baseModel,
      activeChatId: 1,
      activeChatMessages: [],
    });

    await useLLMStore
      .getState()
      .sendChatMessage('explain ML', 1, noSources, settings);
    await useLLMStore.getState().retryLastGeneration();

    expect(
      useLLMStore
        .getState()
        .activeChatMessages.filter((message) => message.role === 'assistant')
        .map((message) => message.content)
    ).toEqual(['Machine learning is a field.']);
  });
});

describe('the model in the background', () => {
  const settings = { systemPrompt: 'be helpful' };

  beforeEach(async () => {
    useLLMStore.getState().appReturnedToForeground();
    await loadModel();
    mockInstance.delete.mockClear();
    mockLLMEngine.load.mockClear();
    mockPersistMessage.mockResolvedValue(42);
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
  });

  afterEach(() => {
    useLLMStore.getState().appReturnedToForeground();
    jest.useRealTimers();
  });

  it('is released a few seconds after the app goes to the background', async () => {
    useLLMStore.getState().appWentToBackground();
    await jest.advanceTimersByTimeAsync(BACKGROUND_RELEASE_DELAY_MS);

    expect(mockInstance.delete).toHaveBeenCalledTimes(1);
    expect(useLLMStore.getState().model).toEqual(baseModel);
  });

  it('stays loaded through a short trip away', async () => {
    useLLMStore.getState().appWentToBackground();
    await jest.advanceTimersByTimeAsync(BACKGROUND_RELEASE_DELAY_MS / 2);
    useLLMStore.getState().appReturnedToForeground();
    await jest.advanceTimersByTimeAsync(BACKGROUND_RELEASE_DELAY_MS * 4);

    expect(mockInstance.delete).not.toHaveBeenCalled();
  });

  it('stays loaded while the app is only inactive', async () => {
    useLLMStore.getState().appLeftForeground();
    await jest.advanceTimersByTimeAsync(BACKGROUND_RELEASE_DELAY_MS * 4);

    expect(mockInstance.delete).not.toHaveBeenCalled();
  });

  it('lets an answer finish before it is released', async () => {
    let finish!: (answer: string) => void;
    mockInstance.generate.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        finish = resolve;
      })
    );
    const turn = useLLMStore
      .getState()
      .sendChatMessage('question', 1, noSources, settings);
    await jest.advanceTimersByTimeAsync(0);

    useLLMStore.getState().appWentToBackground();
    await jest.advanceTimersByTimeAsync(BACKGROUND_RELEASE_DELAY_MS * 3);
    expect(mockInstance.delete).not.toHaveBeenCalled();

    finish('The answer.');
    await jest.advanceTimersByTimeAsync(BACKGROUND_RELEASE_DELAY_MS * 3);
    await turn;
    await jest.advanceTimersByTimeAsync(BACKGROUND_RELEASE_DELAY_MS);

    expect(mockInstance.delete).toHaveBeenCalled();
  });

  it('is loaded again for the next message once the app is back', async () => {
    useLLMStore.getState().appWentToBackground();
    await jest.advanceTimersByTimeAsync(BACKGROUND_RELEASE_DELAY_MS);
    useLLMStore.getState().appReturnedToForeground();
    mockInstance.generate
      .mockResolvedValueOnce(WARMUP_REPLY)
      .mockResolvedValueOnce('Back again.');

    const turn = useLLMStore
      .getState()
      .sendChatMessage('next question', 1, noSources, settings);
    await jest.advanceTimersByTimeAsync(1000);
    await turn;

    expect(mockLLMEngine.load).toHaveBeenCalledTimes(1);
    expect(mockInstance.generate).toHaveBeenCalled();
  });

  it('is warmed up again when it is loaded back for the next message', async () => {
    useLLMStore.getState().appWentToBackground();
    await jest.advanceTimersByTimeAsync(BACKGROUND_RELEASE_DELAY_MS);
    useLLMStore.getState().appReturnedToForeground();
    mockInstance.generate.mockClear();
    mockInstance.generate
      .mockResolvedValueOnce(WARMUP_REPLY)
      .mockResolvedValueOnce('Back again.');

    const turn = useLLMStore
      .getState()
      .sendChatMessage('next question', 1, noSources, settings);
    await jest.advanceTimersByTimeAsync(1000);
    await turn;

    expect(mockInstance.generate.mock.calls[0][0]).toContainEqual({
      role: 'user',
      content: 'hi',
    });
    expect(mockInstance.generate.mock.calls[1][0]).toContainEqual({
      role: 'user',
      content: 'hello',
    });
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'Back again.'
    );
  });

  it('is not warmed up while it is loaded with the app in the background', async () => {
    useLLMStore.getState().appWentToBackground();
    mockInstance.generate.mockClear();

    await useLLMStore.getState().loadModel(baseModel, true);

    expect(mockLLMEngine.load).toHaveBeenCalledTimes(1);
    expect(mockInstance.generate).not.toHaveBeenCalled();
  });
});

describe('warming the model up right after it loads', () => {
  const settings = { systemPrompt: 'be helpful' };
  const warmupPrompt = { role: 'user', content: 'hi' };

  const until = async (ready: () => boolean) => {
    for (let tick = 0; tick < 50 && !ready(); tick++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return ready();
  };

  const warmupThatWaits = (instance = mockInstance) => {
    let finish!: (reply: string) => void;
    instance.generate.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        })
    );
    return (reply: string) => finish(reply);
  };

  beforeEach(() => {
    mockPersistMessage.mockResolvedValue(42);
  });

  it('runs one generation on a tiny prompt and stops it at the first token', async () => {
    mockInstance.generate.mockImplementationOnce(async () => {
      capturedTokenCallback!('Hel');
      capturedTokenCallback!('lo');
      return 'Hello';
    });

    await useLLMStore.getState().loadModel(baseModel);

    expect(mockInstance.generate).toHaveBeenCalledTimes(1);
    expect(mockInstance.generate.mock.calls[0][0]).toContainEqual(warmupPrompt);
    expect(mockInstance.interrupt).toHaveBeenCalledTimes(1);
    expect(useLLMStore.getState().isLoading).toBe(false);
    expect(useLLMStore.getState().model).toEqual(baseModel);
  });

  it('keeps its tokens out of the chat, the metrics and the turn flags', async () => {
    const placeholder: Message = {
      id: -1,
      localId: 7,
      chatId: 1,
      role: 'assistant',
      content: '',
      timestamp: 0,
    };
    useLLMStore.setState({
      isProcessingPrompt: true,
      activeChatId: 1,
      generatingForChatId: 1,
      generatingMessageLocalId: 7,
      activeChatMessages: [placeholder],
    });
    mockInstance.generate.mockImplementationOnce(async () => {
      capturedTokenCallback!('Hel');
      capturedTokenCallback!('lo');
      await flushFrame();
      return 'Hello';
    });

    await useLLMStore.getState().loadModel(baseModel);
    await flushFrame();

    const state = useLLMStore.getState();
    expect(state.activeChatMessages).toEqual([placeholder]);
    expect(state.performance).toEqual({ tokenCount: 0, firstTokenTime: 0 });
    expect(state.isProcessingPrompt).toBe(true);
    expect(state.isGenerating).toBe(false);
    expect(state.generationError).toBeNull();
    expect(Feedback.Feedback.firstToken).not.toHaveBeenCalled();
    expect(mockPersistMessage).not.toHaveBeenCalled();
  });

  it('holds a message sent meanwhile until it is over, then gives it a clean generation', async () => {
    const finishWarmup = warmupThatWaits();
    const loading = useLLMStore.getState().loadModel(baseModel);
    expect(
      await until(() => mockInstance.generate.mock.calls.length === 1)
    ).toBe(true);

    mockInstance.generate.mockImplementationOnce(async () => {
      capturedTokenCallback!('The answer.');
      await flushFrame();
      return 'The answer.';
    });
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
    const turn = useLLMStore
      .getState()
      .sendChatMessage('question', 1, noSources, settings);

    expect(await until(() => mockInstance.generate.mock.calls.length > 1)).toBe(
      false
    );

    capturedTokenCallback!('Hel');
    expect(mockInstance.interrupt).toHaveBeenCalledTimes(1);
    finishWarmup('Hel');
    await loading;
    await turn;

    expect(mockInstance.generate.mock.calls[1][0]).toContainEqual({
      role: 'user',
      content: 'hello',
    });
    expect(mockInstance.interrupt).toHaveBeenCalledTimes(1);
    expect(useLLMStore.getState().activeChatMessages.at(-1)?.content).toBe(
      'The answer.'
    );
    expect(useLLMStore.getState().generationError).toBeNull();
  });

  it('does not fail the load when it throws', async () => {
    mockInstance.generate.mockRejectedValueOnce(new Error('Metal said no'));

    await useLLMStore.getState().loadModel(baseModel);

    expect(useLLMStore.getState().isLoading).toBe(false);
    expect(useLLMStore.getState().model).toEqual(baseModel);
    expect(mockInstance.delete).not.toHaveBeenCalled();
    expect(useLLMStore.getState().generationError).toBeNull();
  });

  describe('against the clock', () => {
    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('interrupts a warm-up that hangs and lets the load finish', async () => {
      const finishWarmup = warmupThatWaits();
      let loaded = false;
      const loading = useLLMStore
        .getState()
        .loadModel(baseModel)
        .then(() => {
          loaded = true;
        });

      await jest.advanceTimersByTimeAsync(MODEL_WARMUP_TIMEOUT_MS - 1);
      expect(loaded).toBe(false);
      expect(mockInstance.interrupt).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(1);
      await loading;

      expect(mockInstance.interrupt).toHaveBeenCalledTimes(1);
      expect(useLLMStore.getState().isLoading).toBe(false);
      expect(useLLMStore.getState().model).toEqual(baseModel);
      finishWarmup('');
    });

    it('never touches the model loaded in its place', async () => {
      const firstInstance = mockInstance;
      const finishFirstWarmup = warmupThatWaits(firstInstance);
      const firstLoad = useLLMStore.getState().loadModel(baseModel);
      await jest.advanceTimersByTimeAsync(MODEL_WARMUP_TIMEOUT_MS);
      await firstLoad;
      const firstTokenCallback = capturedTokenCallback!;

      const secondInstance = makeMockInstance();
      mockLLMEngine.load.mockImplementationOnce(
        async (_namedSources, onToken) => {
          capturedTokenCallback = onToken;
          return secondInstance as unknown as LLMEngine;
        }
      );
      const otherModel = { ...baseModel, id: 2, modelName: 'Other LLM' };
      const switching = useLLMStore.getState().loadModel(otherModel);
      await jest.advanceTimersByTimeAsync(0);

      firstTokenCallback('late');
      finishFirstWarmup('late');
      await jest.advanceTimersByTimeAsync(MODEL_WARMUP_TIMEOUT_MS);
      await switching;

      expect(firstInstance.delete).toHaveBeenCalledTimes(1);
      expect(secondInstance.generate).toHaveBeenCalledTimes(1);
      expect(secondInstance.interrupt).not.toHaveBeenCalled();
      expect(useLLMStore.getState().model).toEqual(otherModel);
    });
  });

  it('makes a benchmark started meanwhile wait for it', async () => {
    const finishWarmup = warmupThatWaits();
    const loading = useLLMStore.getState().loadModel(baseModel);
    expect(
      await until(() => mockInstance.generate.mock.calls.length === 1)
    ).toBe(true);

    const configuredBefore = mockInstance.configure.mock.calls.length;
    const benchmark = useLLMStore.getState().runBenchmark();

    expect(
      await until(
        () => mockInstance.configure.mock.calls.length > configuredBefore
      )
    ).toBe(false);
    expect(mockInstance.generate).toHaveBeenCalledTimes(1);

    finishWarmup('');
    await loading;
    await benchmark;

    expect(mockInstance.generate).toHaveBeenCalledTimes(2);
    expect(mockInstance.generate.mock.calls[1][0]).toContainEqual({
      role: 'user',
      content: 'benchmark prompt text',
    });
  });
});

describe('the conversation digest never holds up the next message', () => {
  const settings = { systemPrompt: 'be helpful' };
  const digestOptions = {
    background: true,
    isComplete: (text: string) => text.includes('\n'),
  };

  const ticks = async (ready: () => boolean) => {
    for (let tick = 0; tick < 50 && !ready(); tick++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return ready();
  };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
  });

  it('interrupts a digest still running when the user sends the next message, and keeps nothing from it', async () => {
    let finishDigest!: (text: string) => void;
    mockInstance.generate.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        finishDigest = resolve;
      })
    );
    mockInstance.interrupt.mockImplementation(() =>
      finishDigest('joke\n\nUser: Another one')
    );
    const digest = useLLMStore
      .getState()
      .generateUtility([{ role: 'user', content: 'topic?' }], digestOptions);
    expect(
      await ticks(() => mockInstance.generate.mock.calls.length === 1)
    ).toBe(true);

    mockInstance.generate.mockResolvedValue('Another joke.');
    await useLLMStore
      .getState()
      .sendChatMessage('Another one', 1, noSources, settings);

    expect(mockInstance.interrupt).toHaveBeenCalled();
    expect(await digest).toBe('');
    expect(mockInstance.generate.mock.calls.length).toBeGreaterThan(1);
  });

  it('drops a digest that was still queued when the next message arrived without ever running it', async () => {
    const callsBefore = mockInstance.generate.mock.calls.length;
    mockInstance.generate.mockResolvedValue('Answer.');
    const digest = useLLMStore
      .getState()
      .generateUtility([{ role: 'user', content: 'topic?' }], digestOptions);
    const turn = useLLMStore
      .getState()
      .sendChatMessage('next', 1, noSources, settings);

    expect(await digest).toBe('');
    await turn;
    const prompts = mockInstance.generate.mock.calls
      .slice(callsBefore)
      .map(([messages]) => JSON.stringify(messages));
    expect(prompts.some((prompt) => prompt.includes('topic?'))).toBe(false);
  });

  it('still holds the turn for a search planner, which belongs to that turn', async () => {
    let finishPlanner!: (text: string) => void;
    mockInstance.generate.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        finishPlanner = resolve;
      })
    );
    const planning = useLLMStore
      .getState()
      .generateUtility([{ role: 'user', content: 'plan' }]);
    await ticks(() => mockInstance.generate.mock.calls.length === 1);

    mockInstance.generate.mockResolvedValue('The answer.');
    const turn = useLLMStore
      .getState()
      .sendChatMessage('question', 1, noSources, settings);

    expect(await ticks(() => mockInstance.generate.mock.calls.length > 1)).toBe(
      false
    );
    expect(mockInstance.interrupt).not.toHaveBeenCalled();
    finishPlanner('');
    await planning;
    await turn;
  });

  it('tells others it is writing a digest only for as long as the digest runs', async () => {
    let finishDigest!: (text: string) => void;
    mockInstance.generate.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        finishDigest = resolve;
      })
    );
    const seen: boolean[] = [];
    const unsubscribe = useLLMStore.subscribe((state) =>
      seen.push(state.isUtilityGenerating)
    );
    const digest = useLLMStore
      .getState()
      .generateUtility([{ role: 'user', content: 'topic?' }], digestOptions);
    expect(useLLMStore.getState().isUtilityGenerating).toBe(true);
    finishDigest('topic\n');
    await digest;
    unsubscribe();
    expect(useLLMStore.getState().isUtilityGenerating).toBe(false);
    expect(seen).toContain(true);
  });

  it('stops a digest as soon as its topic line is complete, instead of letting the model write on', async () => {
    const onToken = capturedTokenCallback!;
    let finishDigest!: (text: string) => void;
    mockInstance.generate.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishDigest = resolve;
          for (const token of ['joke, scarecrow', ' joke', '\n', '\nUser:']) {
            onToken(token);
          }
        })
    );
    mockInstance.interrupt.mockImplementation(() =>
      finishDigest('joke, scarecrow joke\n\nUser:')
    );

    const digest = await useLLMStore
      .getState()
      .generateUtility([{ role: 'user', content: 'topic?' }], digestOptions);

    expect(mockInstance.interrupt).toHaveBeenCalledTimes(1);
    expect(digest).toBe('joke, scarecrow joke\n');
  });
});

describe('a turn held until a reading aloud has wound down', () => {
  const settings = { systemPrompt: 'be helpful' };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    mockInstance.generate.mockResolvedValue('Answer.');
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
  });

  it('shows the question at once and starts generating only after the reading let go', async () => {
    let release!: () => void;
    holdNextTurnUntil(
      new Promise<void>((resolve) => {
        release = resolve;
      })
    );

    const turn = useLLMStore
      .getState()
      .sendChatMessage('question', 1, noSources, settings);
    for (let tick = 0; tick < 20; tick++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    expect(
      useLLMStore.getState().activeChatMessages.map((message) => message.role)
    ).toEqual(['user', 'assistant']);
    expect(mockInstance.generate).not.toHaveBeenCalled();

    release();
    await turn;
    expect(mockInstance.generate).toHaveBeenCalled();
  });

  it('still answers when the reading failed to wind down cleanly', async () => {
    holdNextTurnUntil(Promise.reject(new Error('audio session stuck')));

    await useLLMStore
      .getState()
      .sendChatMessage('question', 1, noSources, settings);

    expect(mockInstance.generate).toHaveBeenCalled();
  });
});

describe('a conversation digest waits for a reading aloud to make its first sound', () => {
  const digestOptions = {
    background: true,
    isComplete: (text: string) => text.includes('\n'),
  };

  const ticks = async (count = 20) => {
    for (let tick = 0; tick < count; tick++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  };

  beforeEach(async () => {
    await loadModel();
    mockInstance.generate.mockResolvedValue('topic\n');
  });

  afterEach(() => {
    holdBackgroundUtilityUntil(Promise.resolve());
  });

  it('starts the digest only once the reading is audible, so the speech model loads without sharing the GPU', async () => {
    let firstSound!: () => void;
    holdBackgroundUtilityUntil(
      new Promise<void>((resolve) => {
        firstSound = resolve;
      })
    );
    const callsBefore = mockInstance.generate.mock.calls.length;

    const digest = useLLMStore
      .getState()
      .generateUtility([{ role: 'user', content: 'topic?' }], digestOptions);
    await ticks();
    expect(mockInstance.generate.mock.calls.length).toBe(callsBefore);

    firstSound();
    expect(await digest).toBe('topic\n');
    expect(mockInstance.generate.mock.calls.length).toBe(callsBefore + 1);
  });

  it('runs the digest anyway when the reading never becomes audible within 15 s', async () => {
    jest.useFakeTimers();
    try {
      holdBackgroundUtilityUntil(new Promise<void>(() => {}));
      const callsBefore = mockInstance.generate.mock.calls.length;

      const digest = useLLMStore
        .getState()
        .generateUtility([{ role: 'user', content: 'topic?' }], digestOptions);
      await jest.advanceTimersByTimeAsync(14_999);
      expect(mockInstance.generate.mock.calls.length).toBe(callsBefore);

      await jest.advanceTimersByTimeAsync(1);
      expect(await digest).toBe('topic\n');
    } finally {
      jest.useRealTimers();
    }
  });

  it('never holds a search planner, which the next answer is waiting for', async () => {
    holdBackgroundUtilityUntil(new Promise<void>(() => {}));
    mockInstance.generate.mockResolvedValue('plan');

    expect(
      await useLLMStore
        .getState()
        .generateUtility([{ role: 'user', content: 'plan' }])
    ).toBe('plan');
  });
});

describe('time to first token is measured from the moment the message was sent', () => {
  const settings = { systemPrompt: 'be helpful' };
  const WAIT_BEFORE_GENERATION_MS = 60;

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
  });

  it('counts the wait before generation starts, which the runner alone never sees', async () => {
    let now = 1_000;
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    const onToken = capturedTokenCallback!;
    mockInstance.generate.mockImplementation(async () => {
      onToken('Hi');
      return 'Hi there.';
    });
    const slowSources = async () => {
      now += WAIT_BEFORE_GENERATION_MS;
      return noSources();
    };

    await useLLMStore
      .getState()
      .sendChatMessage('What is two plus two?', 1, slowSources, settings);

    const answer = mockPersistMessage.mock.calls
      .map(([, message]) => message as Message)
      .find((message) => message.role === 'assistant');
    expect(answer?.timeToFirstToken).toBe(WAIT_BEFORE_GENERATION_MS);
  });
});

describe('a utility prompt whose opening stays in the model memory', () => {
  const settings = { systemPrompt: 'be helpful' };
  const opening: LLMMessage[] = [
    { role: 'system', content: 'Sort messages.' },
    { role: 'user', content: 'Message: hi' },
    { role: 'assistant', content: 'EASY' },
  ];
  const settled = async () => {
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
  };

  beforeEach(async () => {
    await loadModel();
    mockPersistMessage.mockResolvedValue(42);
    useLLMStore.setState({ activeChatId: 1, activeChatMessages: [] });
    mockInstance.generate.mockResolvedValue('EASY');
  });

  afterEach(() => {
    keepUtilityPrefixWarm(null);
  });

  it('tells the engine how much of the prompt to keep', async () => {
    const question = [...opening, { role: 'user' as const, content: 'hello' }];

    await useLLMStore
      .getState()
      .generateUtility(question, { keptPrefixLength: opening.length });

    expect(mockInstance.generate).toHaveBeenLastCalledWith(question, {
      keptPrefixLength: opening.length,
    });
  });

  it('reads the opening as soon as it is asked to keep it', async () => {
    keepUtilityPrefixWarm(opening);
    await settled();

    expect(mockInstance.primeKeptPrefix).toHaveBeenCalledWith(opening);
  });

  it('reads the opening again once an answer has taken the model memory', async () => {
    keepUtilityPrefixWarm(opening);
    await settled();
    mockInstance.primeKeptPrefix.mockClear();
    mockInstance.generate.mockResolvedValue('Four.');

    await useLLMStore
      .getState()
      .sendChatMessage('What is two plus two?', 1, noSources, settings);
    await settled();

    expect(mockInstance.primeKeptPrefix).toHaveBeenCalledWith(opening);
  });

  it('reads nothing after an answer when no opening is kept', async () => {
    mockInstance.generate.mockResolvedValue('Four.');

    await useLLMStore
      .getState()
      .sendChatMessage('What is two plus two?', 1, noSources, settings);
    await settled();

    expect(mockInstance.primeKeptPrefix).not.toHaveBeenCalled();
  });

  it('leaves the opening alone while the app is in the background', async () => {
    useLLMStore.getState().appWentToBackground();

    keepUtilityPrefixWarm(opening);
    await settled();

    expect(mockInstance.primeKeptPrefix).not.toHaveBeenCalled();
    useLLMStore.getState().appReturnedToForeground();
  });
});
