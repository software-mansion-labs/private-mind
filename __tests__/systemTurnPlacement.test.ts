import { withLateSystemTurnsFolded } from '../utils/systemTurnPlacement';
import { acceptsOnlyLeadingSystemTurn } from '../constants/model-profiles';
import type { LLMMessage } from '../types/llmMessage';

const SYSTEM: LLMMessage = { role: 'system', content: 'You are helpful.' };
const QUESTION: LLMMessage = { role: 'user', content: 'Jaka jest stolica?' };
const NOTE: LLMMessage = { role: 'system', content: '(Answer in Polish.)' };

describe('a prompt for a template that takes system turns only first', () => {
  it('moves the answer-language note into the question it follows', () => {
    expect(withLateSystemTurnsFolded([SYSTEM, QUESTION, NOTE])).toEqual([
      SYSTEM,
      { role: 'user', content: 'Jaka jest stolica? (Answer in Polish.)' },
    ]);
  });

  it('leaves no system turn after the first one, however many came late', () => {
    const earlier: LLMMessage = { role: 'assistant', content: 'Warszawa.' };
    const folded = withLateSystemTurnsFolded([
      SYSTEM,
      QUESTION,
      NOTE,
      earlier,
      QUESTION,
      NOTE,
    ]);

    expect(folded.slice(1).map((message) => message.role)).toEqual([
      'user',
      'assistant',
      'user',
    ]);
  });

  it('turns a note that follows an answer into a user turn instead of putting it in the answer', () => {
    const answer: LLMMessage = { role: 'assistant', content: 'Warszawa.' };

    expect(withLateSystemTurnsFolded([SYSTEM, QUESTION, answer, NOTE])).toEqual(
      [SYSTEM, QUESTION, answer, { role: 'user', content: NOTE.content }]
    );
  });

  it('folds the note into the question when the prompt has no leading system turn', () => {
    expect(withLateSystemTurnsFolded([QUESTION, NOTE])).toEqual([
      { role: 'user', content: 'Jaka jest stolica? (Answer in Polish.)' },
    ]);
  });

  it('keeps a prompt whose only system turn already leads', () => {
    const prompt = [SYSTEM, QUESTION];

    expect(withLateSystemTurnsFolded(prompt)).toEqual(prompt);
  });

  it('keeps a picture attached to the question the note is moved into', () => {
    const pictured: LLMMessage = { ...QUESTION, mediaPath: 'file:///a.jpg' };

    expect(withLateSystemTurnsFolded([SYSTEM, pictured, NOTE])[1]).toEqual({
      ...pictured,
      content: 'Jaka jest stolica? (Answer in Polish.)',
    });
  });
});

describe('which models take system turns only first', () => {
  it('is Qwen 3.5, whose template refuses a later system message', () => {
    expect(
      acceptsOnlyLeadingSystemTurn({
        modelName: 'Qwen 3.5 - 0.8B',
        family: 'Qwen 3.5',
      })
    ).toBe(true);
  });

  it('is not the families the app already ships', () => {
    expect(
      acceptsOnlyLeadingSystemTurn({
        modelName: 'LFM 3 - 1.7B',
        family: 'LFM 3',
      })
    ).toBe(false);
  });
});
