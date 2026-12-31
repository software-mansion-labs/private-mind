import { AppState } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { useAutoReadAloud } from '../hooks/read-aloud/useAutoReadAloud';
import { useLLMStore } from '../store/llmStore';
import { useSettingsStore } from '../store/settingsStore';
import type { Message } from '../database/chatRepository';

const mockToggle = jest.fn();
const mockPrewarmLive = jest.fn(() => Promise.resolve());
const mockReleaseLive = jest.fn();
const mockBeginLive = jest.fn(() => Promise.resolve(true));
const mockFeedLive = jest.fn();
const mockCloseLive = jest.fn((_answer: unknown) => false);
const mockReadWrittenAnswer = jest.fn();

jest.mock('../store/llmStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useLLMStore: create(() => ({
      isGenerating: false,
      isProcessingPrompt: false,
      isBenchmarking: false,
      isLoading: false,
      generatingForChatId: null,
      activeChatId: null,
      activeChatMessages: [],
    })),
  };
});

jest.mock('../store/readAloudStore', () => ({
  useReadAloudStore: {
    getState: () => ({
      toggle: mockToggle,
      prewarmLive: mockPrewarmLive,
      releaseLive: mockReleaseLive,
      beginLive: mockBeginLive,
      feedLive: mockFeedLive,
      closeLive: mockCloseLive,
      readWrittenAnswer: mockReadWrittenAnswer,
    }),
  },
  readAloudBlockedByModel: (state: {
    isGenerating: boolean;
    isProcessingPrompt: boolean;
    isBenchmarking: boolean;
    isLoading: boolean;
  }) =>
    state.isGenerating ||
    state.isProcessingPrompt ||
    state.isBenchmarking ||
    state.isLoading,
}));

const CHAT = 4;
const SENTENCE = 'The weather today is sunny and the temperature will be warm.';

const answer = (overrides: Partial<Message> = {}): Message =>
  ({
    id: 21,
    role: 'assistant',
    content: SENTENCE,
    chatId: CHAT,
    timestamp: 1,
    ...overrides,
  }) as Message;

const startTurn = () =>
  act(() => {
    useLLMStore.setState({
      isGenerating: true,
      generatingForChatId: CHAT,
      activeChatId: CHAT,
    });
  });

const endTurn = (last: Message) =>
  act(() => {
    useLLMStore.setState({
      isGenerating: false,
      generatingForChatId: null,
      activeChatMessages: [answer({ id: 20, role: 'user' }), last],
    });
  });

const streamAnswer = (content: string) =>
  act(() => {
    useLLMStore.setState({
      activeChatMessages: [
        answer({ id: 20, role: 'user' }),
        answer({ id: 0, content }),
      ],
    });
  });

let moveApp: (state: string) => void = () => {};
const stopWatching = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  moveApp = () => {};
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _type: string,
    handler: (state: string) => void
  ) => {
    moveApp = handler;
    return { remove: stopWatching };
  }) as never);
  mockCloseLive.mockImplementation(() => false);
  useSettingsStore.setState({
    readAloudAuto: true,
    readAloudVoices: {},
    readAloudSpeedByConfig: {},
    readAloudUseAnyway: false,
  });
  useLLMStore.setState({
    isGenerating: false,
    generatingForChatId: null,
    activeChatId: CHAT,
    activeChatMessages: [answer({ id: 3 })],
  } as never);
});

describe('useAutoReadAloud', () => {
  it('reads a newly finished answer once', () => {
    renderHook(() => useAutoReadAloud(CHAT, false));
    startTurn();
    endTurn(answer());

    expect(mockToggle).toHaveBeenCalledTimes(1);
    expect(mockToggle).toHaveBeenCalledWith(
      21,
      expect.objectContaining({ language: 'en', text: SENTENCE })
    );
  });

  it('does not read when the phone was judged too slow', () => {
    useSettingsStore.setState({
      readAloudQuality: 'balanced',
      readAloudSpeedByConfig: { 'ios:balanced': 2 },
    });
    renderHook(() => useAutoReadAloud(CHAT, false));
    startTurn();
    endTurn(answer());
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('reads on a too slow phone when the owner chose to use it anyway', () => {
    useSettingsStore.setState({
      readAloudQuality: 'balanced',
      readAloudSpeedByConfig: { 'ios:balanced': 2 },
      readAloudUseAnyway: true,
    });
    renderHook(() => useAutoReadAloud(CHAT, false));
    startTurn();
    endTurn(answer());
    expect(mockToggle).toHaveBeenCalledTimes(1);
  });

  it('does not read the answers that were already in the chat', () => {
    renderHook(() => useAutoReadAloud(CHAT, false));
    act(() => {
      useLLMStore.setState({
        activeChatMessages: [answer({ id: 8 })],
      } as never);
    });
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('does not read an answer the owner stopped', () => {
    renderHook(() => useAutoReadAloud(CHAT, false));
    startTurn();
    endTurn(answer({ stoppedByUser: true }));
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('does not read an answer that was cut short', () => {
    renderHook(() => useAutoReadAloud(CHAT, false));
    startTurn();
    endTurn(answer({ cutShortReason: 'memory' as never }));
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('does nothing while the setting is off', () => {
    useSettingsStore.setState({ readAloudAuto: false });
    renderHook(() => useAutoReadAloud(CHAT, false));
    startTurn();
    endTurn(answer());
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('does nothing while suspended, for example during dictation', () => {
    renderHook(() => useAutoReadAloud(CHAT, true));
    startTurn();
    endTurn(answer());
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('ignores a turn that belongs to another chat', () => {
    renderHook(() => useAutoReadAloud(CHAT, false));
    act(() => {
      useLLMStore.setState({
        isGenerating: true,
        generatingForChatId: 99,
      } as never);
    });
    endTurn(answer());
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('speaks with the voice chosen for the language', () => {
    useSettingsStore.setState({ readAloudVoices: { en: 'en_male_angry' } });
    renderHook(() => useAutoReadAloud(CHAT, false));
    startTurn();
    endTurn(answer());
    expect(mockToggle).toHaveBeenCalledWith(
      21,
      expect.objectContaining({ voice: 'en_male_angry' })
    );
  });

  describe('live speech', () => {
    describe('when the app leaves the screen', () => {
      it('lets the voice model go in the background', () => {
        renderHook(() => useAutoReadAloud(CHAT, false));

        moveApp('background');

        expect(mockReleaseLive).toHaveBeenCalledTimes(1);
      });

      it('keeps the voice model while the app is only covered for a moment', () => {
        renderHook(() => useAutoReadAloud(CHAT, false));

        moveApp('inactive');

        expect(mockReleaseLive).not.toHaveBeenCalled();
      });

      it('loads the voice model again when the app comes back', () => {
        renderHook(() => useAutoReadAloud(CHAT, false));
        mockPrewarmLive.mockClear();

        moveApp('background');
        moveApp('active');

        expect(mockPrewarmLive).toHaveBeenCalledTimes(1);
      });

      it('does not load the voice model on return while suspended', () => {
        renderHook(() => useAutoReadAloud(CHAT, true));

        moveApp('background');
        moveApp('active');

        expect(mockReleaseLive).toHaveBeenCalledTimes(1);
        expect(mockPrewarmLive).not.toHaveBeenCalled();
      });

      it('stops watching the app when the chat screen closes', () => {
        const { unmount } = renderHook(() => useAutoReadAloud(CHAT, false));

        unmount();

        expect(stopWatching).toHaveBeenCalledTimes(1);
      });
    });

    it('starts speaking while the answer is still being written and feeds it what has arrived', async () => {
      renderHook(() => useAutoReadAloud(CHAT, false));
      startTurn();
      streamAnswer('The weather today');
      await act(async () => {});
      streamAnswer('The weather today is sunny.');

      expect(mockBeginLive).toHaveBeenCalledTimes(1);
      expect(mockFeedLive).toHaveBeenLastCalledWith(
        'The weather today is sunny.'
      );
    });

    it('tells the live reading the language the question was asked in', async () => {
      renderHook(() => useAutoReadAloud(CHAT, false));
      startTurn();
      act(() => {
        useLLMStore.setState({
          activeChatMessages: [
            answer({
              id: 20,
              role: 'user',
              content:
                'Jak zaparzyć dobrą herbatę? Odpowiedz w czterech zdaniach.',
            }),
            answer({ id: 0, content: 'Aby zaparzyć' }),
          ],
        });
      });

      expect(mockBeginLive).toHaveBeenCalledWith(expect.any(Function), 'pl');
    });

    it('lets the live reading finish the answer instead of reading it again', async () => {
      mockCloseLive.mockImplementation(() => true);
      renderHook(() => useAutoReadAloud(CHAT, false));
      startTurn();
      streamAnswer('The weather today');
      await act(async () => {});
      endTurn(answer());

      expect(mockCloseLive).toHaveBeenCalledWith(
        expect.objectContaining({ id: 21 })
      );
      expect(mockToggle).not.toHaveBeenCalled();
    });

    it('ends a live reading it can no longer follow, so nothing waits on an answer whose end it will not hear', async () => {
      const { rerender } = renderHook(
        ({ suspended }: { suspended: boolean }) =>
          useAutoReadAloud(CHAT, suspended),
        { initialProps: { suspended: false } }
      );
      startTurn();
      streamAnswer('The weather today');
      await act(async () => {});

      rerender({ suspended: true });

      expect(mockCloseLive).toHaveBeenCalledWith(null);
    });

    it('does not start a live reading it stopped following before the voice was ready', async () => {
      const { unmount } = renderHook(() => useAutoReadAloud(CHAT, false));
      startTurn();
      streamAnswer('The weather today');
      const [stillWanted] = mockBeginLive.mock.calls[0] as unknown as [
        () => boolean,
      ];
      expect(stillWanted()).toBe(true);

      unmount();

      expect(stillWanted()).toBe(false);
    });

    it('leaves a finished reading alone when the chat screen closes', async () => {
      mockCloseLive.mockImplementation(() => true);
      const { unmount } = renderHook(() => useAutoReadAloud(CHAT, false));
      startTurn();
      streamAnswer('The weather today');
      await act(async () => {});
      endTurn(answer());
      mockCloseLive.mockClear();

      unmount();

      expect(mockCloseLive).not.toHaveBeenCalled();
    });

    it('starts one live reading per turn', async () => {
      renderHook(() => useAutoReadAloud(CHAT, false));
      startTurn();
      streamAnswer('The weather');
      streamAnswer('The weather today');
      await act(async () => {});
      endTurn(answer());
      startTurn();
      streamAnswer('Tomorrow');
      await act(async () => {});

      expect(mockBeginLive).toHaveBeenCalledTimes(2);
    });

    it('reads the whole answer once it is written on a phone whose live voice fell behind', async () => {
      useSettingsStore.setState({
        readAloudSpeedByConfig: { 'ios:live': 0.98 },
      });
      renderHook(() => useAutoReadAloud(CHAT, false));
      startTurn();
      streamAnswer('The weather today is sunny.');
      await act(async () => {});
      endTurn(answer());

      expect(mockBeginLive).not.toHaveBeenCalled();
      expect(mockReadWrittenAnswer).toHaveBeenCalledWith(
        expect.objectContaining({ id: 21, content: SENTENCE })
      );
      expect(mockToggle).not.toHaveBeenCalled();
    });

    it('keeps reading live on a phone whose live voice keeps up', async () => {
      useSettingsStore.setState({
        readAloudSpeedByConfig: { 'ios:live': 0.65 },
      });
      renderHook(() => useAutoReadAloud(CHAT, false));
      startTurn();
      streamAnswer('The weather today is sunny.');
      await act(async () => {});

      expect(mockBeginLive).toHaveBeenCalledTimes(1);
    });

    it('keeps the voice loaded while autoplay is on and lets it go when autoplay is turned off', async () => {
      renderHook(() => useAutoReadAloud(CHAT, false));
      await act(async () => {});
      expect(mockPrewarmLive).toHaveBeenCalled();
      expect(mockReleaseLive).not.toHaveBeenCalled();

      await act(async () => {
        useSettingsStore.setState({ readAloudAuto: false });
      });

      expect(mockReleaseLive).toHaveBeenCalledTimes(1);
    });

    describe('every way a turn ends closes its live reading exactly once', () => {
      const liveTurnOn = async (chatId = CHAT) => {
        const hook = renderHook(
          ({ id, suspended }: { id: number; suspended: boolean }) =>
            useAutoReadAloud(id, suspended),
          { initialProps: { id: chatId, suspended: false } }
        );
        startTurn();
        streamAnswer('The weather today');
        await act(async () => {});
        return hook;
      };

      it('closes it with the answer when the answer is written', async () => {
        const { unmount } = await liveTurnOn();
        endTurn(answer());
        unmount();

        expect(mockCloseLive).toHaveBeenCalledTimes(1);
        expect(mockCloseLive).toHaveBeenCalledWith(
          expect.objectContaining({ id: 21 })
        );
      });

      it('ends it when the owner presses stop', async () => {
        const { unmount } = await liveTurnOn();
        endTurn(answer({ id: -1, stoppedByUser: true }));
        unmount();

        expect(mockCloseLive.mock.calls).toEqual([[null]]);
        expect(mockToggle).not.toHaveBeenCalled();
      });

      it('ends it when the generation fails and the answer is dropped', async () => {
        const { unmount } = await liveTurnOn();
        endTurn(answer({ id: 20, role: 'user' }));
        unmount();

        expect(mockCloseLive.mock.calls).toEqual([[null]]);
      });

      it('ends it when the chat model is switched mid-answer', async () => {
        const { unmount } = await liveTurnOn();
        act(() => {
          useLLMStore.setState({ isLoading: true } as never);
        });
        endTurn(answer({ id: -1, stoppedByUser: true }));
        unmount();

        expect(mockCloseLive.mock.calls).toEqual([[null]]);
      });

      it('ends it when the owner switches to another chat', async () => {
        const { rerender, unmount } = await liveTurnOn();
        rerender({ id: CHAT + 1, suspended: false });
        endTurn(answer());
        unmount();

        expect(mockCloseLive.mock.calls).toEqual([[null]]);
      });

      it('ends it when autoplay is turned off mid-answer', async () => {
        const { unmount } = await liveTurnOn();
        act(() => {
          useSettingsStore.setState({ readAloudAuto: false });
        });
        endTurn(answer());
        unmount();

        expect(mockCloseLive.mock.calls).toEqual([[null]]);
      });

      it('ends it when the chat screen closes mid-answer', async () => {
        const { unmount } = await liveTurnOn();
        unmount();
        endTurn(answer());

        expect(mockCloseLive.mock.calls).toEqual([[null]]);
      });

      it('closes the old turn once before a regenerated answer starts its own reading', async () => {
        const { unmount } = await liveTurnOn();
        endTurn(answer());
        startTurn();
        streamAnswer('A new take on the weather');
        await act(async () => {});
        endTurn(answer({ id: 22 }));
        unmount();

        expect(mockBeginLive).toHaveBeenCalledTimes(2);
        expect(mockCloseLive.mock.calls).toEqual([
          [expect.objectContaining({ id: 21 })],
          [expect.objectContaining({ id: 22 })],
        ]);
      });
    });

    it('keeps the voice loaded when the chat screen closes, so the next chat speaks without reloading it', async () => {
      const { unmount } = renderHook(() => useAutoReadAloud(CHAT, false));
      await act(async () => {});

      unmount();

      expect(mockReleaseLive).not.toHaveBeenCalled();
    });
  });
});
