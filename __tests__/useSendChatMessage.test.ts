import { Keyboard } from 'react-native';
import { useSendChatMessage } from '../components/chat-screen/useSendChatMessage';
import { useLLMStore } from '../store/llmStore';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { Model } from '../database/modelRepository';
import type { MessagesHandle } from '../components/chat-screen/Messages';
import type { RetrievalStats } from '../database/chatRepository';
import { buildMessageSources } from '../utils/messageSources';
import * as turnWindowPlanner from '../utils/planTurnWindow';
import { runWebSearch } from '../utils/web/runWebSearch';
import Toast from 'react-native-toast-message';
import type { OPSQLiteVectorStore } from '@react-native-rag/op-sqlite';
import type { Attachment } from '../hooks/useAttachment';
import { WEB_SKIP_COPY } from '../constants/web-copy';
import { useCpuSupportStore } from '../store/cpuSupportStore';
import { useSettingsStore } from '../store/settingsStore';
import * as conversationRecall from '../utils/recall/recallEmbeddings';
import * as memoryHeadroom from '../utils/memoryHeadroom';
import * as pinModel from '../components/chat-screen/send/pinModelForSend';

const mockStopReadAloud = jest.fn();
const mockWebSearchReady = { current: true };
const mockPhoneCanSearch = { current: true };
const mockHoldNextTurnUntil = jest.fn();
jest.mock('../store/readAloudStore', () => ({
  useReadAloudStore: { getState: () => ({ stop: mockStopReadAloud }) },
}));

jest.mock('../utils/afterUiUpdates', () => ({
  runAfterUiUpdates: (callback: () => void) => callback(),
  dismissKeyboardAfterUiUpdates: () =>
    jest.requireActual('react-native').Keyboard.dismiss(),
}));

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('../utils/cpuSupport', () => ({
  cpuLacksLseAtomics: async () => false,
}));
jest.mock('../database/chatRepository', () => ({
  checkIfChatExists: jest.fn(async () => true),
}));
jest.mock('../utils/persistImage', () => ({
  persistImage: jest.fn(async (path: string) => path),
}));
jest.mock('../utils/messageSources', () => ({
  buildMessageSources: jest.fn(async () => ({
    context: [],
    sourceDocuments: [],
    preferredSourceDocuments: [],
  })),
}));
jest.mock('../utils/web/runWebSearch', () => ({ runWebSearch: jest.fn() }));
jest.mock('../constants/model-profiles', () => ({
  ...jest.requireActual('../constants/model-profiles'),
  isWebSearchReady: () => mockWebSearchReady.current,
}));
jest.mock('../utils/modelCompatibility', () => ({
  ...jest.requireActual('../utils/modelCompatibility'),
  hasMemoryForWebSearch: () => mockPhoneCanSearch.current,
}));
jest.mock('../utils/web/scrape/webViewScrapeProvider', () => ({
  webViewScrapeProvider: { releaseHost: jest.fn() },
}));
jest.mock('../utils/network', () => ({ isDeviceOnline: async () => true }));
jest.mock('../constants/model-profiles', () => ({
  ...jest.requireActual('../constants/model-profiles'),
  isWebSearchReady: () => mockWebSearchReady.current,
}));
jest.mock('../utils/modelCompatibility', () => ({
  ...jest.requireActual('../utils/modelCompatibility'),
  hasMemoryForWebSearch: () => mockPhoneCanSearch.current,
  isMemoryConstrained: () => false,
}));
const mockAddChat = jest.fn(async (_title: string, _modelId: number) => 9);
jest.mock('../store/chatStore', () => ({
  useChatStore: () => ({
    addChat: mockAddChat,
    updateLastUsed: jest.fn(),
    enableSource: jest.fn(),
  }),
}));
jest.mock('../store/sourceStore', () => ({
  useSourceStore: { getState: () => ({ sources: [{ id: 5 }] }) },
}));
const webEnabledByChat: Record<number, boolean> = {};
jest.mock('../store/webSearchStore', () => ({
  useWebSearchStore: {
    getState: () => ({
      isEnabled: (chatId: number) => !!webEnabledByChat[chatId],
      resetTrace: jest.fn(),
      transfer: jest.fn(),
      setSearchingWeb: jest.fn(),
      pushWebSearchEvent: jest.fn(),
    }),
  },
}));
jest.mock('react-native-toast-message', () => ({
  __esModule: true,
  default: { show: jest.fn(), hide: jest.fn() },
}));
jest.mock('../store/embeddingModelStore', () => ({
  useEmbeddingModelStore: { getState: () => ({ status: 'idle' }) },
}));
const mockModelInMemory = { current: true };

jest.mock('../store/llmStore', () => {
  const state = {
    isGenerating: false,
    isProcessingPrompt: false,
    generatingForChatId: null as number | null,
    model: { id: 1, modelName: 'Test LLM' },
    activeChatDigest: null,
    sendChatMessage: jest.fn(async () => true),
    runWithModelOffloaded: jest.fn(),
    interrupt: jest.fn(() => {
      state.isGenerating = false;
      state.isProcessingPrompt = false;
      state.generatingForChatId = null;
    }),
    loadModel: jest.fn(async () => {}),
  };
  type MockState = typeof state;
  const listeners = new Set<(mockCurrent: MockState) => void>();
  const subscribe = (listener: (mockCurrent: MockState) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const setState = (patch: Partial<MockState>) => {
    Object.assign(state, patch);
    listeners.forEach((listener) => listener(state));
  };
  const store = Object.assign(() => state, {
    getState: () => state,
    setState,
    subscribe,
  });
  return {
    useLLMStore: store,
    holdNextTurnUntil: (released: Promise<unknown>) =>
      mockHoldNextTurnUntil(released),
    isModelInMemory: () => mockModelInMemory.current && state.model !== null,
  };
});

const mockedState = () =>
  useLLMStore.getState() as unknown as {
    isGenerating: boolean;
    isProcessingPrompt: boolean;
    generatingForChatId: number | null;
    model: { id: number; modelName: string } | null;
    sendChatMessage: jest.Mock;
    interrupt: jest.Mock;
    loadModel: jest.Mock;
  };

const messagesRef = {
  current: {
    onMessageSent: jest.fn(),
    cancelMessageSent: jest.fn(),
  } as unknown as MessagesHandle,
};

const flushPromises = () =>
  new Promise<void>((resolve) => setImmediate(resolve));

const noSwitchInFlight = async () => undefined;

const useSend = (
  chatId = 1,
  loading = false,
  waitForModelSwitch?: () => Promise<Model | undefined>,
  model: Model = { id: 1, modelName: 'Test LLM' } as Model
) =>
  useSendChatMessage({
    chatId,
    model,
    messageHistory: [],
    chatSettings: {
      systemPrompt: '',
      thinkingEnabled: false,
    },
    enabledSources: [],
    vectorStore: null,
    embeddings: null,
    messagesRef,
    db: {} as SQLiteDatabase,
    isGenerating: false,
    isModelLoading: loading,
    isSwitching: !!waitForModelSwitch,
    waitForModelSwitch: waitForModelSwitch ?? noSwitchInFlight,
  });

beforeEach(() => {
  const state = mockedState();
  state.isGenerating = false;
  state.isProcessingPrompt = false;
  state.generatingForChatId = null;
  state.sendChatMessage.mockClear();
  state.interrupt.mockClear();
  state.loadModel.mockClear();
  state.model = { id: 1, modelName: 'Test LLM' };
  (Toast.show as jest.Mock).mockClear();
  Object.keys(webEnabledByChat).forEach(
    (key) => delete webEnabledByChat[Number(key)]
  );
});

describe('a reading that is running while the user sends', () => {
  beforeEach(() => mockStopReadAloud.mockClear());

  it('ends when a message is sent', async () => {
    await useSend(1)('hello');
    expect(mockStopReadAloud).toHaveBeenCalledTimes(1);
  });

  it('ends even when the send is refused as busy', async () => {
    const state = mockedState();
    state.isGenerating = true;
    state.generatingForChatId = 1;

    expect(await useSend(1)('again')).toBe('busy');
    expect(mockStopReadAloud).toHaveBeenCalledTimes(1);
  });

  it('keeps running when there is nothing to send', async () => {
    expect(await useSend(1)('   ')).toBe('nothing-to-send');
    expect(mockStopReadAloud).not.toHaveBeenCalled();
  });

  it('keeps running when the send is invalid for the model or the processor', async () => {
    const outdated = {
      id: 1,
      modelName: 'Qwen 3 - 0.6B',
      isDownloaded: true,
      outdatedSources: ['https://example.com/v0.9.0/model.pte'],
      updateRequired: true,
    } as Model;
    expect(await useSend(1, false, undefined, outdated)('hello')).toBe(
      'model-needs-update'
    );
    expect(await useSend(1)('look', '/tmp/photo.jpg')).toBe(
      'image-unsupported'
    );
    useCpuSupportStore.setState({ lacksLseAtomics: true });
    try {
      expect(await useSend(1)('hello')).toBe('cpu-unsupported');
    } finally {
      useCpuSupportStore.setState({ lacksLseAtomics: false });
    }
    expect(mockStopReadAloud).not.toHaveBeenCalled();
  });

  const stopThatHangs = () => {
    let finishStopping!: () => void;
    const stopped = new Promise<void>((resolve) => {
      finishStopping = resolve;
    });
    mockStopReadAloud.mockImplementationOnce(() => stopped);
    return { stopped, finishStopping: () => finishStopping() };
  };

  it('sends without waiting for the reading to wind down, holding the turn until it has', async () => {
    mockHoldNextTurnUntil.mockClear();
    const { stopped, finishStopping } = stopThatHangs();
    const state = mockedState();
    state.isProcessingPrompt = true;
    state.generatingForChatId = 4;

    expect(await useSend(7)('hello')).toBe(true);

    expect(state.sendChatMessage).toHaveBeenCalledTimes(1);
    expect(mockHoldNextTurnUntil).toHaveBeenCalledWith(stopped);
    expect(mockStopReadAloud.mock.invocationCallOrder[0]).toBeLessThan(
      state.interrupt.mock.invocationCallOrder[0]!
    );
    expect(mockHoldNextTurnUntil.mock.invocationCallOrder[0]).toBeLessThan(
      state.sendChatMessage.mock.invocationCallOrder[0]!
    );
    finishStopping();
  });

  it('loads no model before the reading has released its own', async () => {
    const { finishStopping } = stopThatHangs();
    const state = mockedState();
    state.model = null;

    const sending = useSend(1)('hello');
    await flushPromises();
    expect(state.loadModel).not.toHaveBeenCalled();

    finishStopping();
    await sending;
    expect(state.loadModel).toHaveBeenCalledTimes(1);
  });
});

describe('a double tap on send', () => {
  it('sends the message once and refuses the second tap as busy', async () => {
    const state = mockedState();
    const send = useSend(1);

    const outcomes = await Promise.all([send('hello'), send('hello')]);

    expect(outcomes).toEqual([true, 'busy']);
    expect(state.sendChatMessage).toHaveBeenCalledTimes(1);
  });

  it('takes the next message once the first has been handed over', async () => {
    const send = useSend(1);
    expect(await send('hello')).toBe(true);
    expect(await send('again')).toBe(true);
    expect(mockedState().sendChatMessage).toHaveBeenCalledTimes(2);
  });

  it('takes the next message after a refusal', async () => {
    const send = useSend(1);
    expect(await send('   ')).toBe('nothing-to-send');
    expect(await send('hello')).toBe(true);
  });
});

describe('sending while another turn is open', () => {
  it('refuses a second message for the chat that is already answering', async () => {
    const state = mockedState();
    state.isGenerating = true;
    state.generatingForChatId = 1;

    expect(await useSend(1)('again')).toBe('busy');
    expect(state.sendChatMessage).not.toHaveBeenCalled();
    expect(state.interrupt).not.toHaveBeenCalled();
  });

  it('stops the other chat’s turn and sends, instead of answering the old question here (Pixel: drawer → New chat)', async () => {
    const state = mockedState();
    state.isProcessingPrompt = true;
    state.generatingForChatId = 4;

    expect(await useSend(7)('Czy jest tam jedzenie vege?')).toBe(true);
    expect(state.interrupt).toHaveBeenCalledTimes(1);
    expect(state.sendChatMessage).toHaveBeenCalledWith(
      'Czy jest tam jedzenie vege?',
      7,
      expect.any(Function),
      expect.anything(),
      undefined,
      undefined
    );
  });

  it('sends normally when nothing is in flight', async () => {
    expect(await useSend(1)('hello')).toBe(true);
    expect(mockedState().interrupt).not.toHaveBeenCalled();
  });

  it('refuses a model the new engine cannot run yet, without trying to load it', async () => {
    const state = mockedState();
    state.model = null;
    const outdated = {
      id: 1,
      modelName: 'Qwen 3 - 0.6B',
      isDownloaded: true,
      outdatedSources: ['https://example.com/v0.9.0/model.pte'],
      updateRequired: true,
    } as Model;

    expect(await useSend(1, false, undefined, outdated)('hello')).toBe(
      'model-needs-update'
    );
    expect(state.loadModel).not.toHaveBeenCalled();
    expect(state.sendChatMessage).not.toHaveBeenCalled();
  });

  it('still sends with a model whose newer files are optional', async () => {
    const optional = {
      id: 1,
      modelName: 'Qwen 3 - 0.6B',
      isDownloaded: true,
      outdatedSources: ['https://example.com/v0.11.0/model.pte'],
      updateRequired: false,
    } as Model;

    expect(await useSend(1, false, undefined, optional)('hello')).toBe(true);
  });

  it('refuses an empty message', async () => {
    expect(await useSend(1)('   ')).toBe('nothing-to-send');
    expect(mockedState().sendChatMessage).not.toHaveBeenCalled();
  });

  it('names the processor, not a load that will never finish, on a CPU the engine cannot run', async () => {
    const loaded = mockedState().model;
    mockedState().model = null;
    useCpuSupportStore.setState({ lacksLseAtomics: true });
    try {
      expect(await useSend(1)('hello')).toBe('cpu-unsupported');
      expect(mockedState().sendChatMessage).not.toHaveBeenCalled();
      expect(mockedState().loadModel).not.toHaveBeenCalled();
    } finally {
      useCpuSupportStore.setState({ lacksLseAtomics: false });
      mockedState().model = loaded;
    }
  });

  it('takes a send that arrives while the model is still coming up', async () => {
    const loaded = mockedState().model;
    mockedState().model = null;
    try {
      expect(await useSend(1, true)('hello')).toBe(true);
      expect(mockedState().sendChatMessage).toHaveBeenCalled();
    } finally {
      mockedState().model = loaded;
    }
  });

  it('still sends while a load is in flight over a model that is already up', async () => {
    expect(await useSend(1, true)('hello')).toBe(true);
    expect(mockedState().sendChatMessage).toHaveBeenCalled();
  });
});

describe('a send that lands while the model is being switched', () => {
  it('waits for the switch instead of refusing the message', async () => {
    let settle = () => {};
    const switched = new Promise<undefined>((resolve) => {
      settle = () => resolve(undefined);
    });

    const sent = useSend(1, false, () => switched)('hello');
    expect(mockedState().sendChatMessage).not.toHaveBeenCalled();

    settle();
    expect(await sent).toBe(true);
    expect(mockedState().sendChatMessage).toHaveBeenCalled();
  });
});

describe('a send that lands inside the switch window', () => {
  const qwen = { id: 1, modelName: 'Qwen 3 - 0.6B' } as Model;
  const gemma = { id: 2, modelName: 'Gemma 4 - 2B' } as Model;
  const { checkIfChatExists } = jest.requireMock(
    '../database/chatRepository'
  ) as { checkIfChatExists: jest.Mock };

  const useSendDuringSwitchTo = (landedOn: Model | undefined) => {
    if (landedOn) mockedState().model = landedOn;
    return useSendChatMessage({
      chatId: 1,
      model: qwen,
      messageHistory: [],
      chatSettings: { systemPrompt: '', thinkingEnabled: false },
      enabledSources: [],
      vectorStore: null,
      embeddings: null,
      messagesRef,
      db: {} as SQLiteDatabase,
      isGenerating: false,
      isModelLoading: false,
      isSwitching: true,
      waitForModelSwitch: async () => landedOn,
    })('hello');
  };

  beforeEach(() => mockAddChat.mockClear());

  it('does not load the previous model back once the switch has landed', async () => {
    expect(await useSendDuringSwitchTo(gemma)).toBe(true);

    expect(mockedState().loadModel).not.toHaveBeenCalled();
    expect(mockedState().sendChatMessage).toHaveBeenCalled();
  });

  it('pins the new chat to the model the switch landed on', async () => {
    checkIfChatExists.mockResolvedValueOnce(false);

    await useSendDuringSwitchTo(gemma);

    expect(mockAddChat).toHaveBeenCalledWith(expect.any(String), gemma.id);
  });

  it('keeps the model the screen held when the switch did not land', async () => {
    checkIfChatExists.mockResolvedValueOnce(false);

    await useSendDuringSwitchTo(undefined);

    expect(mockedState().loadModel).not.toHaveBeenCalled();
    expect(mockAddChat).toHaveBeenCalledWith(expect.any(String), qwen.id);
  });
});

describe('the send transition', () => {
  it('arms the pin before the keyboard is told to close', async () => {
    const dismiss = jest
      .spyOn(Keyboard, 'dismiss')
      .mockImplementation(() => {});
    const onMessageSent = messagesRef.current.onMessageSent as jest.Mock;
    onMessageSent.mockClear();

    await useSend(1)('hello');

    expect(onMessageSent).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(onMessageSent.mock.invocationCallOrder[0]).toBeLessThan(
      dismiss.mock.invocationCallOrder[0]
    );
    dismiss.mockRestore();
  });
});

describe('the model in the header is the one that answers', () => {
  const usePinnedTo = (model: Model) =>
    useSendChatMessage({
      chatId: 1,
      model,
      messageHistory: [],
      chatSettings: {
        systemPrompt: '',
        thinkingEnabled: false,
      },
      enabledSources: [],
      vectorStore: null,
      embeddings: null,
      messagesRef,
      db: {} as SQLiteDatabase,
      isGenerating: false,
      isModelLoading: false,
      isSwitching: false,
      waitForModelSwitch: noSwitchInFlight,
    });

  it('loads the chat’s model before sending, so a new chat does not answer with the last one', async () => {
    const gemma = { id: 2, modelName: 'Gemma 4 - 2B' } as Model;

    expect(await usePinnedTo(gemma)('hello')).toBe(true);

    const state = mockedState();
    expect(state.loadModel).toHaveBeenCalledWith(gemma);
    expect(state.loadModel.mock.invocationCallOrder[0]).toBeLessThan(
      state.sendChatMessage.mock.invocationCallOrder[0]
    );
  });

  it('asks for no load when the chat’s model is already the resident one', async () => {
    const resident = { id: 1, modelName: 'Test LLM' } as Model;

    expect(await usePinnedTo(resident)('hello')).toBe(true);

    expect(mockedState().loadModel).not.toHaveBeenCalled();
  });

  it('loads nothing for a send it refuses', async () => {
    const state = mockedState();
    state.isGenerating = true;
    state.generatingForChatId = 1;

    expect(
      await usePinnedTo({ id: 2, modelName: 'Gemma 4 - 2B' } as Model)('hi')
    ).toBe('busy');
    expect(state.loadModel).not.toHaveBeenCalled();
  });
});

describe('what a turn paid for its sources', () => {
  const capturedBuildSources = () =>
    mockedState().sendChatMessage.mock.calls[0][2] as (
      signal?: AbortSignal
    ) => Promise<{ retrievalStats?: RetrievalStats; webSubQueries?: string[] }>;

  const useSendWith = (
    overrides: Partial<Parameters<typeof useSendChatMessage>[0]>
  ) =>
    useSendChatMessage({
      chatId: 1,
      model: { id: 1, modelName: 'Test LLM' } as Model,
      messageHistory: [],
      chatSettings: {
        systemPrompt: '',
        thinkingEnabled: false,
      },
      enabledSources: [],
      vectorStore: null,
      embeddings: null,
      messagesRef,
      db: {} as SQLiteDatabase,
      isGenerating: false,
      isModelLoading: false,
      isSwitching: false,
      waitForModelSwitch: noSwitchInFlight,
      ...overrides,
    });

  it('counts the chunks the attached documents contributed', async () => {
    (buildMessageSources as jest.Mock).mockResolvedValueOnce({
      context: ['first chunk', 'second chunk'],
      sourceDocuments: [],
      preferredSourceDocuments: [],
    });

    await useSendWith({
      enabledSources: [1],
      vectorStore: {} as never,
    })('what does the report say?');

    const built = await capturedBuildSources()();

    expect(built.retrievalStats?.rag).toEqual({
      ms: expect.any(Number),
      chunks: 2,
    });
    expect(built.retrievalStats?.web).toBeUndefined();
  });

  it('separates the pages it opened from the pages it only listed', async () => {
    (runWebSearch as jest.Mock).mockResolvedValueOnce({
      context: ['a web chunk'],
      sourceDocuments: [
        { name: 'A', kind: 'web', url: 'https://a.example', read: true },
        { name: 'B', kind: 'web', url: 'https://b.example', read: false },
        { name: 'C', kind: 'web', url: 'https://c.example', read: true },
      ],
      telemetry: {
        needsSearch: true,
        intent: 'today',
        plannedQueries: ['what happened today', 'news today'],
        finalLabel: 'correct',
      },
    });

    webEnabledByChat[1] = true;

    await useSendWith({})('what happened today?');

    const built = await capturedBuildSources()();

    expect(built.retrievalStats?.web).toEqual({
      ms: expect.any(Number),
      sources: 3,
      read: 2,
      queries: 2,
    });
    expect(built.retrievalStats?.rag).toBeUndefined();
  });

  const searchPlanned = (intentKind: string, plannedQueries: string[]) =>
    (runWebSearch as jest.Mock).mockResolvedValueOnce({
      context: ['a web chunk'],
      sourceDocuments: [
        { name: 'A', kind: 'web', url: 'https://a.example', read: true },
      ],
      telemetry: {
        needsSearch: true,
        intent: 'last US presidential election winner',
        intentKind,
        plannedQueries,
        finalLabel: 'correct',
      },
    });

  it('does not pass extra search queries off as parts of a single question', async () => {
    searchPlanned('person', [
      'last US presidential election winner',
      '2026 US presidential election result',
    ]);
    webEnabledByChat[1] = true;

    await useSendWith({})('Who won the last presidential election in the USA?');
    const built = await capturedBuildSources()();

    expect(built.webSubQueries).toBeUndefined();
    expect(built.retrievalStats?.web?.queries).toBe(2);
  });

  it('keeps one part per named thing when the question compares them', async () => {
    searchPlanned('comparison', [
      'bitcoin price today',
      'ethereum price today',
    ]);
    webEnabledByChat[1] = true;

    await useSendWith({})('compare the prices of bitcoin and ethereum');
    const built = await capturedBuildSources()();

    expect(built.webSubQueries).toEqual([
      'bitcoin price today',
      'ethereum price today',
    ]);
  });

  it('reports only the planned window for a turn with no documents and no search', async () => {
    await useSendWith({})('hello');

    const built = await capturedBuildSources()();

    expect(Object.keys(built.retrievalStats ?? {})).toEqual(['window']);
  });
});

describe('a turn that starts while the chat is being looked up', () => {
  it('gives the composer back instead of dropping the message in an existing chat', async () => {
    const { checkIfChatExists } = jest.requireMock(
      '../database/chatRepository'
    ) as { checkIfChatExists: jest.Mock };
    const state = mockedState();

    checkIfChatExists.mockImplementationOnce(async () => {
      state.isProcessingPrompt = true;
      return true;
    });

    expect(await useSend(1)('hello')).toBe(false);

    expect(state.sendChatMessage).not.toHaveBeenCalled();
    expect(messagesRef.current?.cancelMessageSent).toHaveBeenCalled();
  });
});

describe('the web toggle the composer is showing', () => {
  it('decides the turn when the sources are built, not when the message was sent', async () => {
    webEnabledByChat[1] = true;
    const state = mockedState();

    await useSend()('what is the weather in Kraków');
    const buildSources = state.sendChatMessage.mock.calls[0][2];

    webEnabledByChat[1] = false;
    await buildSources();
    expect(Toast.show).not.toHaveBeenCalled();

    webEnabledByChat[1] = true;
    await buildSources();
    expect(Toast.show).toHaveBeenCalled();
  });
});

describe('web search in a chat that has a document', () => {
  const useDocumentChatSend = () =>
    useSendChatMessage({
      chatId: 1,
      model: { id: 1, modelName: 'Test LLM' } as Model,
      messageHistory: [],
      chatSettings: { systemPrompt: '', thinkingEnabled: false },
      enabledSources: [5],
      vectorStore: {} as OPSQLiteVectorStore,
      embeddings: null,
      messagesRef,
      db: {} as SQLiteDatabase,
      isGenerating: false,
      isModelLoading: false,
      isSwitching: false,
      waitForModelSwitch: noSwitchInFlight,
    });

  const lastBuildSources = () => {
    const calls = mockedState().sendChatMessage.mock.calls;
    return calls[calls.length - 1][2] as () => Promise<unknown>;
  };

  beforeEach(() => {
    (runWebSearch as jest.Mock).mockReset();
    (runWebSearch as jest.Mock).mockResolvedValue({
      context: [],
      sourceDocuments: [],
      telemetry: { needsSearch: false },
    });
    webEnabledByChat[1] = true;
  });

  it('searches the web for a later message once the document is already in the chat', async () => {
    await useDocumentChatSend()('what is the weather in Kraków');

    await lastBuildSources()();

    expect(runWebSearch).toHaveBeenCalled();
    expect(Toast.show).not.toHaveBeenCalledWith(
      expect.objectContaining({ text1: WEB_SKIP_COPY.documents })
    );
  });

  it('tells web search and the prompt that the turn answers from the document when retrieval found passages', async () => {
    (buildMessageSources as jest.Mock).mockResolvedValueOnce({
      context: ['report chunk'],
      sourceDocuments: [{ name: 'report.pdf', documentId: 5 }],
      preferredSourceDocuments: [],
    });
    await useDocumentChatSend()('what is the weather in Kraków');

    const built = (await lastBuildSources()()) as {
      answersFromDocument: boolean;
    };

    expect(runWebSearch).toHaveBeenCalledWith(
      expect.objectContaining({ answersFromDocument: true })
    );
    expect(built.answersFromDocument).toBe(true);
  });

  it('treats the turn as a web turn when the document had nothing for the question', async () => {
    await useDocumentChatSend()('what is the weather in Kraków');

    const built = (await lastBuildSources()()) as {
      answersFromDocument: boolean;
    };

    expect(runWebSearch).toHaveBeenCalledWith(
      expect.objectContaining({ answersFromDocument: false })
    );
    expect(built.answersFromDocument).toBe(false);
  });

  it('hands the window planned for this turn to its sources and its prompt', async () => {
    const planned = jest
      .spyOn(turnWindowPlanner, 'planTurnWindow')
      .mockResolvedValue({
        memory: 'auto',
        stats: { tokens: 8192, reason: 'whole-document' },
        ceilingTokens: 8192,
        passesWholeDocument: true,
      });
    await useDocumentChatSend()('summarise this', undefined, [
      { type: 'document', sourceId: 5, name: 'report.pdf' } as Attachment,
    ]);

    const built = (await lastBuildSources()()) as {
      ceilingTokens?: number;
      retrievalStats: RetrievalStats;
    };
    planned.mockRestore();

    expect(buildMessageSources).toHaveBeenLastCalledWith(
      expect.objectContaining({ passWholeDocument: true })
    );
    expect(built.ceilingTokens).toBe(8192);
    expect(built.retrievalStats.window).toEqual({
      tokens: 8192,
      reason: 'whole-document',
    });
  });

  it('plans the window for the model that answers, at the size chosen when the message was sent', async () => {
    const planned = jest.spyOn(turnWindowPlanner, 'planTurnWindow');
    useSettingsStore.setState({ conversationMemory: 'high' });
    await useDocumentChatSend()('summarise this', undefined, [
      { type: 'document', sourceId: 5, name: 'report.pdf' } as Attachment,
    ]);
    useSettingsStore.setState({ conversationMemory: 'low' });
    const readyModel = { id: 2, modelName: 'Second LLM' } as Model;

    expect(planned).not.toHaveBeenCalled();
    const buildSources = lastBuildSources() as (
      signal?: AbortSignal,
      readyModel?: Model
    ) => Promise<{ conversationMemory?: string }>;
    const built = await buildSources(undefined, readyModel);

    expect(planned).toHaveBeenCalledWith(
      expect.objectContaining({ model: readyModel, memory: 'high' })
    );
    expect(built.conversationMemory).toBe('high');
    planned.mockRestore();
    useSettingsStore.setState({ conversationMemory: 'auto' });
  });

  it('keeps the web out of the message the document is attached to', async () => {
    await useDocumentChatSend()('summarise this', undefined, [
      { type: 'document', sourceId: 5, name: 'report.pdf' } as Attachment,
    ]);

    await lastBuildSources()();

    expect(runWebSearch).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: WEB_SKIP_COPY.documents })
    );
  });
});

describe('embedding the conversation for recall', () => {
  const turn = (id: number, content: string) => ({
    id,
    chatId: 1,
    role: id % 2 === 0 ? ('assistant' as const) : ('user' as const),
    content,
    timestamp: id,
  });
  const useSendWithHistory = (messageHistory: ReturnType<typeof turn>[]) =>
    useSendChatMessage({
      chatId: 1,
      model: { id: 1, modelName: 'Test LLM' } as Model,
      messageHistory,
      chatSettings: { systemPrompt: '', thinkingEnabled: false },
      enabledSources: [5],
      vectorStore: {} as OPSQLiteVectorStore,
      embeddings: null,
      messagesRef,
      db: {} as SQLiteDatabase,
      isGenerating: false,
      isModelLoading: false,
      isSwitching: false,
      waitForModelSwitch: noSwitchInFlight,
    });
  const buildLastSources = () => {
    const calls = mockedState().sendChatMessage.mock.calls;
    return (calls[calls.length - 1][2] as () => Promise<unknown>)();
  };

  let embedded: jest.SpyInstance;
  beforeEach(() => {
    embedded = jest
      .spyOn(conversationRecall, 'embedConversationForRecall')
      .mockResolvedValue(null);
  });
  afterEach(() => embedded.mockRestore());

  it('embeds nothing in a short chat that fits the window', async () => {
    await useSendWithHistory([turn(1, 'hello'), turn(2, 'hi there')])('and?');
    await buildLastSources();

    expect(embedded).not.toHaveBeenCalled();
  });

  it('embeds only the older messages of a long chat, not the recent turns that are kept', async () => {
    const history = Array.from({ length: 200 }, (_, index) =>
      turn(index + 1, `message ${index + 1} ${'about the harbour '.repeat(10)}`)
    );
    await useSendWithHistory(history)('what did I say about the harbour?');
    await buildLastSources();

    const { messages } = embedded.mock.calls[0]![0] as {
      messages: { id: number }[];
    };
    expect(messages.length).toBeGreaterThan(0);
    expect(messages.length).toBeLessThan(history.length);
    expect(messages.map((message) => message.id)).not.toContain(200);
  });
});

describe('a photo for the model that will answer', () => {
  const textModel = { id: 1, modelName: 'Qwen 3 - 0.6B' } as Model;
  const visionModel = {
    id: 2,
    modelName: 'LFM 2.5 VL - 450M',
    vision: true,
  } as Model;

  const useSendPhoto = (
    model: Model,
    waitForModelSwitch?: () => Promise<Model | undefined>
  ) =>
    useSendChatMessage({
      chatId: 1,
      model,
      messageHistory: [],
      chatSettings: { systemPrompt: '', thinkingEnabled: false },
      enabledSources: [],
      vectorStore: null,
      embeddings: null,
      messagesRef,
      db: {} as SQLiteDatabase,
      isGenerating: false,
      isModelLoading: false,
      isSwitching: !!waitForModelSwitch,
      waitForModelSwitch: waitForModelSwitch ?? (async () => model),
    })('what is this?', 'file:///photo.jpg');

  it('refuses a photo for a model without vision and starts nothing', async () => {
    expect(await useSendPhoto(textModel)).toBe('image-unsupported');

    expect(mockedState().sendChatMessage).not.toHaveBeenCalled();
    expect(mockedState().loadModel).not.toHaveBeenCalled();
    expect(mockedState().interrupt).not.toHaveBeenCalled();
  });

  it('refuses a photo sent while switching from a vision model to a text model', async () => {
    mockedState().model = textModel;

    expect(await useSendPhoto(visionModel, async () => textModel)).toBe(
      'image-unsupported'
    );
    expect(mockedState().sendChatMessage).not.toHaveBeenCalled();
  });

  it('sends a photo to a model with vision', async () => {
    mockedState().model = visionModel;

    expect(await useSendPhoto(visionModel)).toBe(true);
    expect(mockedState().sendChatMessage).toHaveBeenCalledWith(
      'what is this?',
      1,
      expect.any(Function),
      expect.anything(),
      'file:///photo.jpg',
      undefined
    );
  });
});

describe('a send that the free memory cannot carry', () => {
  const shortOn = (
    ...steps: Parameters<typeof memoryHeadroom.hasHeadroomFor>[0][]
  ) =>
    jest
      .spyOn(memoryHeadroom, 'hasHeadroomFor')
      .mockImplementation((step) => !steps.includes(step));

  afterEach(() => {
    jest.restoreAllMocks();
    mockWebSearchReady.current = true;
    mockPhoneCanSearch.current = true;
  });

  it('refuses a web search turn when headroom for web search is short, before touching any model', async () => {
    const state = mockedState();
    state.model = null;
    const pin = jest.spyOn(pinModel, 'pinModelForSend');
    webEnabledByChat[1] = true;
    shortOn('webSearch');

    expect(await useSend(1)('cena rtx 5080')).toBe('no-memory-for-web-search');
    expect(pin).not.toHaveBeenCalled();
    expect(state.loadModel).not.toHaveBeenCalled();
    expect(state.sendChatMessage).not.toHaveBeenCalled();
  });

  const visionModel = { id: 1, modelName: 'Test VL', vision: true } as Model;

  it('refuses a turn with an image when headroom for images is short, before touching any model', async () => {
    const state = mockedState();
    const pin = jest.spyOn(pinModel, 'pinModelForSend');
    shortOn('image');

    expect(
      await useSend(1, false, undefined, visionModel)('look', '/tmp/photo.jpg')
    ).toBe('no-memory-for-image');
    expect(pin).not.toHaveBeenCalled();
    expect(state.sendChatMessage).not.toHaveBeenCalled();
  });

  it('leaves an image on a model without vision to the image-unsupported refusal', async () => {
    mockedState();
    shortOn('image');

    expect(await useSend(1)('look', '/tmp/photo.jpg')).toBe(
      'image-unsupported'
    );
  });

  it('sends a plain turn even when every feature is short of headroom', async () => {
    const state = mockedState();
    shortOn('image', 'documents', 'webSearch');

    expect(await useSend(1)('hello')).toBe(true);
    expect(state.sendChatMessage).toHaveBeenCalledTimes(1);
  });

  it('sends a web search turn when headroom is ample', async () => {
    const state = mockedState();
    webEnabledByChat[1] = true;
    shortOn();

    expect(await useSend(1)('cena rtx 5080')).toBe(true);
    expect(state.sendChatMessage).toHaveBeenCalledTimes(1);
  });

  it('answers a photo turn when only web search is short, since a photo turn does not search', async () => {
    const state = mockedState();
    webEnabledByChat[1] = true;
    shortOn('webSearch');

    expect(
      await useSend(1, false, undefined, visionModel)('look', '/tmp/photo.jpg')
    ).toBe(true);
    expect(state.sendChatMessage).toHaveBeenCalledTimes(1);
  });

  it('names the missing vision, not web memory, for a photo to a text model in a web chat', async () => {
    webEnabledByChat[1] = true;
    shortOn('webSearch');

    expect(await useSend(1)('look', '/tmp/photo.jpg')).toBe(
      'image-unsupported'
    );
  });

  it('answers in a web chat when only web search is short and the model cannot search', async () => {
    const state = mockedState();
    webEnabledByChat[1] = true;
    shortOn('webSearch');
    mockWebSearchReady.current = false;

    expect(await useSend(1)('cena rtx 5080')).toBe(true);
    expect(state.sendChatMessage).toHaveBeenCalledTimes(1);
  });

  it('answers in a web chat when only web search is short and the phone is too small to search', async () => {
    const state = mockedState();
    webEnabledByChat[1] = true;
    shortOn('webSearch');
    mockPhoneCanSearch.current = false;

    expect(await useSend(1)('cena rtx 5080')).toBe(true);
    expect(state.sendChatMessage).toHaveBeenCalledTimes(1);
  });

  it('takes the next message after a memory refusal', async () => {
    webEnabledByChat[1] = true;
    const short = shortOn('webSearch');
    const send = useSend(1);

    expect(await send('cena rtx 5080')).toBe('no-memory-for-web-search');
    short.mockImplementation(() => true);
    expect(await send('cena rtx 5080')).toBe(true);
  });
});

describe('a send that has no memory to start the pinned model', () => {
  const sizedModel = { id: 1, modelName: 'Test LLM', modelSize: 4 } as Model;

  afterEach(() => {
    jest.restoreAllMocks();
    mockModelInMemory.current = true;
  });

  it('refuses with no-memory-for-model and starts no load when nothing is loaded', async () => {
    const state = mockedState();
    state.model = null;
    const gate = jest
      .spyOn(memoryHeadroom, 'hasHeadroomToLoad')
      .mockReturnValue(false);

    expect(await useSend(1, false, undefined, sizedModel)('hello')).toBe(
      'no-memory-for-model'
    );
    expect(gate).toHaveBeenCalledWith(sizedModel);
    expect(state.loadModel).not.toHaveBeenCalled();
    expect(state.sendChatMessage).not.toHaveBeenCalled();
  });

  it('refuses with no-memory-for-model when dictation released the selected model', async () => {
    const state = mockedState();
    mockModelInMemory.current = false;
    jest.spyOn(memoryHeadroom, 'hasHeadroomToLoad').mockReturnValue(false);

    expect(await useSend(1, false, undefined, sizedModel)('hello')).toBe(
      'no-memory-for-model'
    );
    expect(state.sendChatMessage).not.toHaveBeenCalled();
  });

  const loadedModel = { id: 2, modelName: 'Gemma 4 - 2B' };

  it('refuses a switch the freed memory cannot carry, instead of answering with the loaded model', async () => {
    const state = mockedState();
    state.model = loadedModel;
    const gate = jest
      .spyOn(memoryHeadroom, 'hasHeadroomToLoad')
      .mockReturnValue(false);

    expect(await useSend(1, false, undefined, sizedModel)('hello')).toBe(
      'no-memory-for-model'
    );
    expect(gate).toHaveBeenCalledWith(sizedModel, loadedModel);
    expect(state.loadModel).not.toHaveBeenCalled();
    expect(state.sendChatMessage).not.toHaveBeenCalled();
  });

  it('leaves another chat answering when the switch this send needs cannot fit', async () => {
    const state = mockedState();
    state.model = loadedModel;
    state.isGenerating = true;
    state.generatingForChatId = 4;
    jest.spyOn(memoryHeadroom, 'hasHeadroomToLoad').mockReturnValue(false);

    expect(await useSend(7, false, undefined, sizedModel)('hello')).toBe(
      'no-memory-for-model'
    );
    expect(state.interrupt).not.toHaveBeenCalled();
  });

  it('switches to the chat’s model when the freed memory carries it', async () => {
    const state = mockedState();
    state.model = loadedModel;
    jest.spyOn(memoryHeadroom, 'hasHeadroomToLoad').mockReturnValue(true);

    expect(await useSend(1, false, undefined, sizedModel)('hello')).toBe(true);
    expect(state.loadModel).toHaveBeenCalledWith(sizedModel);
  });

  it('starts the load when nothing is loaded and the memory is there', async () => {
    const state = mockedState();
    state.model = null;
    jest.spyOn(memoryHeadroom, 'hasHeadroomToLoad').mockReturnValue(true);

    await useSend(1, false, undefined, sizedModel)('hello');

    expect(state.loadModel).toHaveBeenCalled();
  });

  it('does not consult the gate when a model is already loaded', async () => {
    const state = mockedState();
    const gate = jest
      .spyOn(memoryHeadroom, 'hasHeadroomToLoad')
      .mockReturnValue(false);

    expect(await useSend(1, false, undefined, sizedModel)('hello')).toBe(true);
    expect(gate).not.toHaveBeenCalled();
    expect(state.sendChatMessage).toHaveBeenCalledTimes(1);
  });

  it('does not consult the gate while a model is already loading', async () => {
    const state = mockedState();
    state.model = null;
    const gate = jest
      .spyOn(memoryHeadroom, 'hasHeadroomToLoad')
      .mockReturnValue(false);

    await useSend(1, true, undefined, sizedModel)('hello');

    expect(gate).not.toHaveBeenCalled();
  });
});
