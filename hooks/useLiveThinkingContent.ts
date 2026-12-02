import { useLLMStore } from '../store/llmStore';
import type { Message } from '../database/chatRepository';
import { parseThinkingContent } from '../utils/thinking';
import { stripSpecialTokens } from '../utils/specialTokens';

export interface MessageRef {
  id: number;
  localId?: number;
}

const isMessage = (message: Message, ref: MessageRef) =>
  ref.localId !== undefined
    ? message.localId === ref.localId
    : message.id === ref.id;

export const thinkingContentOf = (content: string): string =>
  parseThinkingContent(stripSpecialTokens(content)).thinkingContent ?? '';

export const useLiveThinkingContent = ({ id, localId }: MessageRef): string =>
  useLLMStore((state) => {
    const message = state.activeChatMessages.findLast((candidate) =>
      isMessage(candidate, { id, localId })
    );
    return message ? thinkingContentOf(message.content) : '';
  });
