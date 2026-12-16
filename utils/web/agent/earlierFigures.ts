const MAX_EARLIER_ANSWERS = 3;
const MAX_FIGURE_LINE_CHARS = 160;
const SENTENCE = /(?:[^.!?।۔\n]|[.!?](?=\S))+(?:[.!?।۔]+|$)/gmu;
const HOLDS_FIGURE = /\d/u;
const MARKDOWN = /[*_`#>]+/g;

const firstFigureSentence = (answer: string): string | null => {
  const sentence = (answer.replace(MARKDOWN, '').match(SENTENCE) ?? [])
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .find((part) => HOLDS_FIGURE.test(part));
  if (!sentence) return null;
  return sentence.length > MAX_FIGURE_LINE_CHARS
    ? `${sentence.slice(0, MAX_FIGURE_LINE_CHARS - 1)}…`
    : sentence;
};

export const earlierFiguresNote = (earlierAnswers: string[]): string | null => {
  const lines = earlierAnswers
    .slice(-MAX_EARLIER_ANSWERS)
    .map(firstFigureSentence)
    .filter((line): line is string => line !== null);
  if (lines.length === 0) return null;
  return [
    'Figures your earlier answers in this chat gave:',
    ...lines.map((line, index) => `${index + 1}. ${line}`),
    'If the question builds on one of these, calculate from that figure as it is; do not search for it again or replace it with a different one.',
  ].join('\n');
};
