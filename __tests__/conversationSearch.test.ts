import {
  describeConversationHits,
  searchConversationMessages,
} from '../utils/tools/conversationSearch';
import type { SearchableMessage } from '../database/chatRepository';

const message = (
  chatId: number,
  content: string,
  role: 'user' | 'assistant' = 'user'
): SearchableMessage => ({
  chatId,
  chatTitle: `Chat ${chatId}`,
  role,
  content,
  timestamp: '2026-11-20 10:00:00',
});

describe('searchConversationMessages', () => {
  const history = [
    message(1, 'My landlord wants 2400 zł rent from January.'),
    message(1, 'You could negotiate the rent increase.', 'assistant'),
    message(2, 'Recommend a lasagne recipe with spinach.'),
    message(3, 'Mój pies Burek ma alergię na kurczaka.'),
  ];

  it('finds the chat where a topic came up, with its title and date', () => {
    const hits = searchConversationMessages('landlord rent', history);
    expect(hits[0]).toMatchObject({
      chatTitle: 'Chat 1',
      date: '2026-11-20',
      excerpt: 'My landlord wants 2400 zł rent from January.',
    });
  });

  it('returns one hit per chat', () => {
    const hits = searchConversationMessages('rent', history);
    expect(hits.filter((hit) => hit.chatTitle === 'Chat 1')).toHaveLength(1);
  });

  it('finds a Polish name in a Polish chat', () => {
    expect(
      searchConversationMessages('Burek alergia', history)[0]?.chatTitle
    ).toBe('Chat 3');
  });

  it('finds nothing for a topic never discussed', () => {
    expect(searchConversationMessages('quantum computing', history)).toEqual(
      []
    );
  });

  it('tells the model plainly when nothing matched', () => {
    expect(describeConversationHits('tax', [])).toBe(
      'No earlier chat mentions "tax".'
    );
  });

  it('says who wrote each excerpt', () => {
    const text = describeConversationHits(
      'negotiate',
      searchConversationMessages('negotiate rent increase', history)
    );
    expect(text).toContain(
      'Chat "Chat 1" (2026-11-20). I answered: You could negotiate'
    );
  });
});
