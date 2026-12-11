import type { ToolUseStatus } from '../../database/chatRepository';

const DETAIL_MAX_CHARS = 600;
const CANCELLED_DETAIL = 'You tapped Cancel, so nothing was done.';
const STATUS_WORD = /^(?:Done|Error|Failed):\s*/;
const SENTENCE_END = /(?<=[.!?])\s+(?=[A-Z"])/;
const INSTRUCTION_TO_MODEL =
  /^(?:Tell|Say|Ask|Use|Do not|Don't|Answer|Suggest|Call|Find|Pass)\b/;
const INSTRUCTION_CLAUSE = /;\s*(?:do not|don't|tell|say)\b.*$/i;

const VERB_FOR_YOU: Record<string, string> = {
  has: 'have',
  is: 'are',
  was: 'were',
  does: 'do',
};

const addressingTheReader = (text: string): string =>
  text
    .replace(
      /\b([Tt])he user (has|is|was|does)\b/g,
      (_, t: string, verb: string) => `${t}he user ${VERB_FOR_YOU[verb]}`
    )
    .replace(/(^|\n)the user\b/g, '$1You')
    .replace(/\bThe user\b/g, 'You')
    .replace(/\bthe user\b/g, 'you');

const withoutInstructionsInLine = (text: string): string =>
  text
    .split(SENTENCE_END)
    .filter((sentence) => !INSTRUCTION_TO_MODEL.test(sentence.trim()))
    .map((sentence) =>
      INSTRUCTION_CLAUSE.test(sentence)
        ? `${sentence.replace(INSTRUCTION_CLAUSE, '')}.`
        : sentence
    )
    .join(' ');

const withoutInstructions = (text: string): string =>
  text
    .split('\n')
    .map(withoutInstructionsInLine)
    .filter((line) => line.trim())
    .join('\n');

const clippedDetail = (text: string): string =>
  text.length <= DETAIL_MAX_CHARS
    ? text
    : `${text.slice(0, DETAIL_MAX_CHARS).trimEnd()}…`;

export const toolResultForPeople = (
  content: string,
  status: ToolUseStatus
): string | undefined => {
  if (status === 'cancelled') return CANCELLED_DETAIL;
  const detail = addressingTheReader(
    withoutInstructions(content.trim().replace(STATUS_WORD, ''))
  ).trim();
  return detail ? clippedDetail(detail) : undefined;
};
