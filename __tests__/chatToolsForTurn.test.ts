import { toolsUsedInPreviousAnswer } from '../components/chat-screen/send/chatToolsForTurn';
import { useLLMStore } from '../store/llmStore';
import type { Message } from '../database/chatRepository';

const answer = (content: string, tools: string[]): Message =>
  ({
    id: 2,
    chatId: 7,
    role: 'assistant',
    content,
    retrievalStats: {
      tools: tools.map((name) => ({ name, label: name, status: 'ok', ms: 1 })),
    },
  }) as unknown as Message;

describe('toolsUsedInPreviousAnswer', () => {
  it('names the tools the last finished answer of this chat used', () => {
    useLLMStore.setState({
      activeChatId: 7,
      activeChatMessages: [
        { id: 1, chatId: 7, role: 'user', content: 'Email Tomasz' } as Message,
        answer('Cancelled. Nothing was done.', ['send_email']),
        { id: 3, chatId: 7, role: 'user', content: 'I meant 2,450' } as Message,
        answer('', []),
      ],
    });

    expect(toolsUsedInPreviousAnswer(7)).toEqual(['send_email']);
  });

  it('names nothing for a chat that is not on screen', () => {
    useLLMStore.setState({
      activeChatId: 8,
      activeChatMessages: [answer('Done.', ['send_email'])],
    });

    expect(toolsUsedInPreviousAnswer(7)).toEqual([]);
  });
});
