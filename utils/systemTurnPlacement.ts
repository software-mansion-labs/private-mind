import type { LLMMessage } from '../types/llmMessage';

const mergedInto = (target: LLMMessage, late: LLMMessage): LLMMessage => ({
  ...target,
  content: `${target.content} ${late.content}`,
});

const isLateSystemTurn = (message: LLMMessage, index: number): boolean =>
  message.role === 'system' && index > 0;

export const withLateSystemTurnsFolded = (
  messages: LLMMessage[]
): LLMMessage[] =>
  messages.reduce<LLMMessage[]>((placed, message, index) => {
    const previous = placed.at(-1);
    if (!previous || !isLateSystemTurn(message, index)) {
      return [...placed, message];
    }
    return [...placed.slice(0, -1), mergedInto(previous, message)];
  }, []);
