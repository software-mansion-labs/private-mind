import type { Message } from '../../database/chatRepository';

export interface TurnSnapshot {
  isGenerating: boolean;
  generatingForChatId: number | null;
  activeChatId: number | null;
  activeChatMessages: Message[];
}

const isFinishedAnswer = (message: Message | undefined): message is Message =>
  !!message &&
  message.role === 'assistant' &&
  message.id > 0 &&
  !message.stoppedByUser &&
  !message.cutShortReason;

export const finishedAnswerOf = (
  previous: TurnSnapshot,
  next: TurnSnapshot,
  chatId: number
): Message | null => {
  const turnEnded = previous.isGenerating && !next.isGenerating;
  const ofThisChat =
    previous.generatingForChatId === chatId && next.activeChatId === chatId;
  if (!turnEnded || !ofThisChat) return null;

  const answer = next.activeChatMessages[next.activeChatMessages.length - 1];
  return isFinishedAnswer(answer) ? answer : null;
};

export const streamingAnswerOf = (
  next: TurnSnapshot,
  chatId: number
): string | null => {
  const ofThisChat =
    next.isGenerating &&
    next.generatingForChatId === chatId &&
    next.activeChatId === chatId;
  if (!ofThisChat) return null;
  const last = next.activeChatMessages[next.activeChatMessages.length - 1];
  return last?.role === 'assistant' && last.id <= 0 ? last.content : null;
};
