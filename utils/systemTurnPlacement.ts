import type { LLMMessage } from '../types/llmMessage';

const mergedInto = (target: LLMMessage, late: LLMMessage): LLMMessage => ({
  ...target,
  content: `${target.content} ${late.content}`,
});

const isLateSystemTurn = (message: LLMMessage, index: number): boolean =>
  message.role === 'system' && index > 0;

const absorbsLateSystemTurn = (message: LLMMessage): boolean =>
  message.role === 'user' || message.role === 'system';

export const withLateSystemTurnsFolded = (
  messages: LLMMessage[]
): LLMMessage[] =>
  messages.reduce<LLMMessage[]>((placed, message, index) => {
    if (!isLateSystemTurn(message, index)) return [...placed, message];
    const previous = placed.at(-1)!;
    if (!absorbsLateSystemTurn(previous)) {
      return [...placed, { role: 'user', content: message.content }];
    }
    return [...placed.slice(0, -1), mergedInto(previous, message)];
  }, []);
