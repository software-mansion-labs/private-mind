import type { Message } from '../database/chatRepository';
import { turnEndedWithAnAnswer } from '../utils/turnEnd';

const CHAT = 7;

const message = (
  role: Message['role'],
  content: string,
  extra: Partial<Message> = {}
): Message => ({ id: 1, chatId: CHAT, role, content, timestamp: 0, ...extra });

const idle = (activeChatMessages: Message[]) => ({
  activeChatMessages,
  generationError: null,
  memoryStalls: {},
  isGenerating: false,
  isProcessingPrompt: false,
  isBenchmarking: false,
});

const answered = [message('user', 'Hi'), message('assistant', 'Hello!')];

describe('turnEndedWithAnAnswer', () => {
  it('is true once the model has answered and nothing is running', () => {
    expect(turnEndedWithAnAnswer(idle(answered), CHAT)).toBe(true);
  });

  it('ignores tool events that follow the answer', () => {
    expect(
      turnEndedWithAnAnswer(
        idle([...answered, message('event', 'tool finished')]),
        CHAT
      )
    ).toBe(true);
  });

  it.each([
    ['a turn is still generating', { isGenerating: true }],
    ['a turn is still being prepared', { isProcessingPrompt: true }],
    ['a benchmark is running', { isBenchmarking: true }],
    ['the turn failed', { generationError: { chatId: CHAT } }],
    ['the turn ran out of memory', { memoryStalls: { [CHAT]: 1 } }],
  ])('is false while %s', (_case, override) => {
    expect(
      turnEndedWithAnAnswer({ ...idle(answered), ...override }, CHAT)
    ).toBe(false);
  });

  it('is false when the user stopped the answer', () => {
    expect(
      turnEndedWithAnAnswer(
        idle([
          message('user', 'Hi'),
          message('assistant', 'Hel', { stoppedByUser: true }),
        ]),
        CHAT
      )
    ).toBe(false);
  });

  it('is false when the user stopped before any answer arrived', () => {
    expect(
      turnEndedWithAnAnswer(
        idle([
          message('user', 'Hi'),
          message('assistant', 'Hello!'),
          message('user', 'More', { stoppedByUser: true }),
        ]),
        CHAT
      )
    ).toBe(false);
  });

  it('is false when the answer was cut short', () => {
    expect(
      turnEndedWithAnAnswer(
        idle([
          message('user', 'Hi'),
          message('assistant', 'Hel', { cutShortReason: 'memory' }),
        ]),
        CHAT
      )
    ).toBe(false);
  });

  it('is false for an empty answer', () => {
    expect(
      turnEndedWithAnAnswer(
        idle([message('user', 'Hi'), message('assistant', '  ')]),
        CHAT
      )
    ).toBe(false);
  });

  it('does not let a failure in another chat hold this chat back', () => {
    expect(
      turnEndedWithAnAnswer(
        { ...idle(answered), generationError: { chatId: CHAT + 1 } },
        CHAT
      )
    ).toBe(true);
  });
});
