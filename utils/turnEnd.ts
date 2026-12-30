import type { Message } from '../database/chatRepository';

interface TurnEndState {
  activeChatMessages: Message[];
  generationError: { chatId: number } | null;
  memoryStalls: Record<number, number>;
  isGenerating: boolean;
  isProcessingPrompt: boolean;
  isBenchmarking: boolean;
}

const lastOf = (messages: Message[], role: Message['role']) =>
  messages.findLast((message) => message.role === role);

export const turnEndedWithAnAnswer = (
  state: TurnEndState,
  chatId: number
): boolean => {
  if (state.isGenerating || state.isProcessingPrompt || state.isBenchmarking) {
    return false;
  }
  if (state.generationError?.chatId === chatId) return false;
  if (state.memoryStalls[chatId] !== undefined) return false;
  const messages = state.activeChatMessages.filter(
    (message) =>
      message.chatId === chatId &&
      (message.role === 'user' || message.role === 'assistant')
  );
  const newest = messages[messages.length - 1];
  if (!newest || newest.role !== 'assistant' || !newest.content.trim()) {
    return false;
  }
  if (newest.stoppedByUser || newest.cutShortReason) return false;
  return !lastOf(messages, 'user')?.stoppedByUser;
};
