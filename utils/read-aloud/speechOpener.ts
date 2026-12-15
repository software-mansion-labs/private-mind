import {
  OPENER_MAX_CHARACTERS,
  OPENER_MIN_CHARACTERS,
  OPENER_MIN_CLAUSE_CHARACTERS,
} from '../../constants/read-aloud';
import { normalized, sentenceEnds, wordBefore } from './sentences';

const HAS_DIGIT = /\d/;
const STARTS_WITH_DIGIT = /^\d/;
const CLAUSE_MARK = /[,;:]$/;

export interface SpeechOpener {
  opener: string;
  rest: string;
}

const safeSpaces = (text: string, limit: number): number[] => {
  const spaces: number[] = [];
  for (let i = 1; i < Math.min(limit, text.length - 1); i++) {
    if (text[i] !== ' ') continue;
    const before = wordBefore(text, i);
    const after = text.slice(i + 1).split(' ', 1)[0] ?? '';
    if (HAS_DIGIT.test(before) || STARTS_WITH_DIGIT.test(after)) continue;
    spaces.push(i);
  }
  return spaces;
};

const cutUnderLimit = (text: string, limit: number): number => {
  const spaces = safeSpaces(text, limit + 1);
  const clause = spaces
    .filter((i) => i >= OPENER_MIN_CLAUSE_CHARACTERS)
    .filter((i) => CLAUSE_MARK.test(wordBefore(text, i)))
    .pop();
  return clause ?? spaces.pop() ?? -1;
};

export const splitSpeechOpener = (
  text: string,
  limit: number = OPENER_MAX_CHARACTERS
): SpeechOpener => {
  const clean = normalized(text);
  if (clean.length <= limit) return { opener: clean, rest: '' };

  const wholeSentences = sentenceEnds(clean).filter(
    (i) => i >= OPENER_MIN_CHARACTERS && i <= limit
  );
  const cut = wholeSentences.pop() ?? cutUnderLimit(clean, limit);
  if (cut < 0) return { opener: clean, rest: '' };
  return { opener: clean.slice(0, cut), rest: clean.slice(cut + 1) };
};
