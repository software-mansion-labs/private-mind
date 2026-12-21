import { act, renderHook } from '@testing-library/react-native';
import { useLLMStore } from '../store/llmStore';
import type { Message } from '../database/chatRepository';
import { useLiveThinkingContent } from '../hooks/useLiveThinkingContent';

const assistant = (patch: Partial<Message>): Message => ({
  id: 1,
  chatId: 1,
  role: 'assistant',
  content: '',
  timestamp: 0,
  ...patch,
});

const setMessages = (activeChatMessages: Message[]) =>
  act(() => {
    useLLMStore.setState({ activeChatMessages });
  });

describe('useLiveThinkingContent', () => {
  it('reads the reasoning of a finished message by its id', () => {
    setMessages([
      assistant({ id: 5, content: '<think>first</think>answer' }),
      assistant({ id: 6, content: '<think>second</think>answer' }),
    ]);

    const { result } = renderHook(() => useLiveThinkingContent({ id: 6 }));

    expect(result.current).toBe('second');
  });

  it('follows the streamed reasoning as tokens arrive', () => {
    setMessages([assistant({ id: -1, localId: 3, content: '<think>Let' })]);
    const { result } = renderHook(() =>
      useLiveThinkingContent({ id: -1, localId: 3 })
    );

    setMessages([
      assistant({ id: -1, localId: 3, content: '<think>Let me check' }),
    ]);

    expect(result.current).toBe('Let me check');
  });

  it('keeps the reasoning when the saved message gets its database id', () => {
    setMessages([
      assistant({ id: 44, localId: 3, content: '<think>done</think>answer' }),
    ]);

    const { result } = renderHook(() =>
      useLiveThinkingContent({ id: -1, localId: 3 })
    );

    expect(result.current).toBe('done');
  });

  it('is empty when the message is not in the open chat', () => {
    setMessages([]);

    const { result } = renderHook(() => useLiveThinkingContent({ id: 9 }));

    expect(result.current).toBe('');
  });
});
