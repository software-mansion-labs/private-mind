import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { Message } from '../database/chatRepository';

jest.mock('react-native-toast-message', () => ({ show: jest.fn() }));

jest.mock('../store/llmStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useLLMStore: create(() => ({
      isGenerating: false,
      isProcessingPrompt: false,
      isBenchmarking: false,
      generatingForChatId: null,
      generationError: null,
      memoryStalls: {},
      activeChatMessages: [],
    })),
  };
});

import Toast from 'react-native-toast-message';
import { useQueuedMessages } from '../components/chat-screen/useQueuedMessages';
import { useLLMStore } from '../store/llmStore';
import { useMessageQueueStore, waitingFor } from '../store/messageQueueStore';

const CHAT = 7;
const NEXT_TURN_DELAY_MS = 300;

const llm = useLLMStore as unknown as {
  setState: (state: Record<string, unknown>) => void;
};

const message = (
  role: Message['role'],
  content: string,
  extra: Partial<Message> = {}
): Message => ({ id: 1, chatId: CHAT, role, content, timestamp: 0, ...extra });

const fakeDb = () => {
  let nextId = 1;
  return {
    getAllAsync: jest.fn().mockResolvedValue([]),
    runAsync: jest
      .fn()
      .mockImplementation(async () => ({ lastInsertRowId: nextId++ })),
  } as unknown as SQLiteDatabase;
};

const turnRuns = () =>
  act(() =>
    llm.setState({
      isGenerating: true,
      generatingForChatId: CHAT,
      generationError: null,
    })
  );

const turnEnds = (answer: Partial<Message> = {}) => {
  act(() =>
    llm.setState({
      isGenerating: false,
      generatingForChatId: null,
      activeChatMessages: [
        message('user', 'Hi'),
        message('assistant', 'Hello!', answer),
      ],
    })
  );
  act(() => {
    jest.advanceTimersByTime(NEXT_TURN_DELAY_MS);
  });
};

const waiting = () =>
  waitingFor(useMessageQueueStore.getState(), CHAT).map(
    (queued) => queued.text
  );

const queue = async (...texts: string[]) => {
  for (const text of texts) {
    await useMessageQueueStore
      .getState()
      .enqueue(CHAT, { text, attachments: [] });
  }
};

describe('useQueuedMessages', () => {
  const appIs = (state: typeof AppState.currentState) => {
    AppState.currentState = state;
  };

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.mocked(Toast.show).mockClear();
    appIs('active');
    llm.setState({
      isGenerating: false,
      isProcessingPrompt: false,
      generatingForChatId: null,
      generationError: null,
      memoryStalls: {},
      activeChatMessages: [],
    });
    useMessageQueueStore.setState({ db: null, queues: {}, handingOver: {} });
    await useMessageQueueStore.getState().setDB(fakeDb());
  });

  afterEach(() => {
    appIs('active');
    jest.useRealTimers();
  });

  it('sends the next queued message when the answer is complete', async () => {
    const send = jest.fn().mockReturnValue(new Promise(() => {}));
    await queue('second question', 'third question');
    renderHook(() => useQueuedMessages(CHAT, send));

    turnRuns();
    expect(send).not.toHaveBeenCalled();
    turnEnds();

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('second question', undefined, []);
    expect(waiting()).toEqual(['third question']);
  });

  it('drops the message from the queue once its turn is running', async () => {
    const send = jest.fn().mockReturnValue(new Promise(() => {}));
    await queue('second question');
    renderHook(() => useQueuedMessages(CHAT, send));
    turnRuns();
    turnEnds();

    turnRuns();

    expect(useMessageQueueStore.getState().queues[CHAT]).toEqual([]);
  });

  it.each([
    ['the user stopped the answer', { stoppedByUser: true }],
    ['the answer was cut short', { cutShortReason: 'memory' as const }],
  ])('keeps the queue waiting when %s', async (_case, answer) => {
    const send = jest.fn();
    await queue('second question');
    renderHook(() => useQueuedMessages(CHAT, send));

    turnRuns();
    turnEnds(answer);

    expect(send).not.toHaveBeenCalled();
    expect(waiting()).toEqual(['second question']);
  });

  it('keeps the queue waiting when the turn failed', async () => {
    const send = jest.fn();
    await queue('second question');
    renderHook(() => useQueuedMessages(CHAT, send));

    turnRuns();
    act(() =>
      llm.setState({ generationError: { chatId: CHAT, message: 'x' } })
    );
    turnEnds();

    expect(send).not.toHaveBeenCalled();
  });

  it('starts nothing while the app is in the background', async () => {
    appIs('background');
    const send = jest.fn();
    await queue('second question');
    renderHook(() => useQueuedMessages(CHAT, send));

    turnRuns();
    turnEnds();

    expect(send).not.toHaveBeenCalled();
    expect(waiting()).toEqual(['second question']);
  });

  it('starts nothing on its own for a queue found waiting at launch', async () => {
    const send = jest.fn();
    await queue('left from yesterday');
    renderHook(() => useQueuedMessages(CHAT, send));
    act(() => {
      jest.advanceTimersByTime(NEXT_TURN_DELAY_MS);
    });

    expect(send).not.toHaveBeenCalled();
  });

  it('sends the next message when the user asks for it', async () => {
    const send = jest.fn().mockReturnValue(new Promise(() => {}));
    await queue('left from yesterday');
    const { result } = renderHook(() => useQueuedMessages(CHAT, send));

    act(() => result.current());

    expect(send).toHaveBeenCalledWith('left from yesterday', undefined, []);
  });

  it('puts a refused message back at the front', async () => {
    const send = jest.fn().mockResolvedValue('busy');
    await queue('second question', 'third question');
    const { result } = renderHook(() => useQueuedMessages(CHAT, send));

    await act(async () => {
      result.current();
    });

    expect(waiting()).toEqual(['second question', 'third question']);
  });

  it('stays quiet when another turn got in first, since its end resumes the queue', async () => {
    const send = jest.fn().mockResolvedValue('busy');
    await queue('second question');
    const { result } = renderHook(() => useQueuedMessages(CHAT, send));

    await act(async () => {
      result.current();
    });

    expect(Toast.show).not.toHaveBeenCalled();
  });

  it('says so when the queued message cannot be sent at all', async () => {
    const send = jest.fn().mockResolvedValue('model-not-started');
    await queue('second question');
    const { result } = renderHook(() => useQueuedMessages(CHAT, send));

    await act(async () => {
      result.current();
    });

    expect(Toast.show).toHaveBeenCalledTimes(1);
    expect(waiting()).toEqual(['second question']);
  });

  it('passes the queued image along with the message', async () => {
    const send = jest.fn().mockReturnValue(new Promise(() => {}));
    const photo = {
      id: 'a',
      type: 'image' as const,
      uri: 'file:///a.png',
      status: 'ready' as const,
    };
    await useMessageQueueStore
      .getState()
      .enqueue(CHAT, { text: 'What is this?', attachments: [photo] });
    const { result } = renderHook(() => useQueuedMessages(CHAT, send));

    act(() => result.current());

    expect(send).toHaveBeenCalledWith('What is this?', 'file:///a.png', [
      photo,
    ]);
  });
});
