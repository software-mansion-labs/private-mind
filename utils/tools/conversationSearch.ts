import type { SearchableMessage } from '../../database/chatRepository';
import { bestWindow, questionTermsFor } from '../recall/recallTerms';

export const CONVERSATION_SEARCH_POOL = 2000;
const MAX_HITS = 3;
const MIN_COVERAGE = 0.34;

export interface ConversationHit {
  chatTitle: string;
  date: string;
  role: 'user' | 'assistant';
  excerpt: string;
  score: number;
}

const dateOf = (timestamp: number | string): string => {
  if (typeof timestamp === 'number') {
    return new Date(timestamp).toISOString().slice(0, 10);
  }
  return String(timestamp).slice(0, 10);
};

export const searchConversationMessages = (
  query: string,
  messages: SearchableMessage[]
): ConversationHit[] => {
  const terms = questionTermsFor(query);
  if (terms.length === 0) return [];
  const bestPerChat = new Map<number, ConversationHit>();
  for (const message of messages) {
    const window = bestWindow(message.content, terms);
    if (window.score < MIN_COVERAGE) continue;
    const current = bestPerChat.get(message.chatId);
    if (current && current.score >= window.score) continue;
    bestPerChat.set(message.chatId, {
      chatTitle: message.chatTitle || 'Untitled chat',
      date: dateOf(message.timestamp),
      role: message.role,
      excerpt: window.text,
      score: window.score,
    });
  }
  return [...bestPerChat.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_HITS);
};

const SPEAKER: Record<ConversationHit['role'], string> = {
  user: 'You wrote',
  assistant: 'I answered',
};

export const describeConversationHits = (
  query: string,
  hits: ConversationHit[]
): string =>
  hits.length === 0
    ? `No earlier chat mentions "${query}".`
    : hits
        .map(
          (hit) =>
            `Chat "${hit.chatTitle}" (${hit.date}). ${SPEAKER[hit.role]}: ${hit.excerpt}`
        )
        .join('\n\n');
