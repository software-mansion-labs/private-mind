import { withAnswerLanguageAfterToolResults } from '../utils/tools/toolResultLanguage';
import { REQUESTED_LANGUAGE } from '../utils/questionLanguage';

const POLISH = { code: 'pl', name: 'Polish' };

describe('withAnswerLanguageAfterToolResults', () => {
  const exchange = [
    { role: 'system', content: 'rules' },
    {
      role: 'user',
      content: 'Ustaw minutnik na 15 minut. (Answer in Polish.)',
    },
    { role: 'assistant', content: '<tool_call>{}</tool_call>' },
    { role: 'tool', content: 'This phone has no Clock app.' },
  ];

  it('ends every tool result with the answer language, since the result is the last thing the model reads', () => {
    const anchored = withAnswerLanguageAfterToolResults(exchange, POLISH);
    expect(anchored[3].content).toBe(
      'This phone has no Clock app. (Answer in Polish.)'
    );
  });

  it('leaves the question, the call and the system prompt as they were', () => {
    const anchored = withAnswerLanguageAfterToolResults(exchange, POLISH);
    expect(anchored.slice(0, 3)).toEqual(exchange.slice(0, 3));
  });

  it('points at the language the user asks for in a translation request', () => {
    const anchored = withAnswerLanguageAfterToolResults(
      exchange,
      REQUESTED_LANGUAGE
    );
    expect(anchored[3].content).toContain(
      'in the language they named; every other word in the language the user wrote in'
    );
  });

  it('points at the question, not at the result, when the language is unknown', () => {
    const anchored = withAnswerLanguageAfterToolResults(exchange, null);
    expect(anchored[3].content).toContain("language of the user's question");
    expect(anchored[3].content).not.toContain('this message');
  });

  it('does not change the messages it was given', () => {
    withAnswerLanguageAfterToolResults(exchange, POLISH);
    expect(exchange[3].content).toBe('This phone has no Clock app.');
  });
});
