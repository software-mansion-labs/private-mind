import { act, renderHook } from '@testing-library/react-native';
import { useAutoReadAloud } from '../hooks/read-aloud/useAutoReadAloud';
import { useLLMStore } from '../store/llmStore';
import { useSettingsStore } from '../store/settingsStore';
import type { Message } from '../database/chatRepository';

const mockToggle = jest.fn();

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
  useReadAloudStore: { getState: () => ({ toggle: mockToggle }) },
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

beforeEach(() => {
  mockToggle.mockClear();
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
});
