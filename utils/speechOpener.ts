import {
  OPENER_MAX_CHARACTERS,
  OPENER_MIN_CHARACTERS,
  OPENER_MIN_CLAUSE_CHARACTERS,
} from '../constants/read-aloud';

export interface SpeechOpener {
  opener: string;
  rest: string;
}

const ABBREVIATIONS = new Set([
  'dr',
  'mr',
  'mrs',
  'ms',
  'prof',
  'sr',
  'jr',
  'vs',
  'etc',
  'inc',
  'ltd',
  'ca',
  'nr',
  'fig',
  'approx',
  'np',
  'itd',
  'itp',
  'tzn',
  'tzw',
  'godz',
  'ul',
  'zob',
  'mgr',
  'inż',
  'bzw',
  'usw',
  'ggf',
  'evtl',
  'bspw',
]);

const WHITESPACE = /\s+/;
const SENTENCE_MARK = /[.!?…]/;
const TRAILING_CLOSERS = /["'”’»)\]}]+$/u;
const OPENS_A_SENTENCE = /^["'“‘«([¿¡]*\p{Lu}/u;
const DIGITS_ONLY = /^\d+$/;
const HAS_DIGIT = /\d/;
const STARTS_WITH_DIGIT = /^\d/;
const CLAUSE_MARK = /[,;:]$/;

const wordBefore = (text: string, end: number): string => {
  const start = text.lastIndexOf(' ', end - 1) + 1;
  return text.slice(start, end);
};

const endsAbbreviation = (word: string): boolean => {
  const bare = word.replace(TRAILING_CLOSERS, '').replace(/\.+$/, '');
  if (DIGITS_ONLY.test(bare) || bare.includes('.')) return true;
  if (bare.length === 1) return true;
  return ABBREVIATIONS.has(bare.toLowerCase());
};

export const sentenceEnds = (text: string): number[] => {
  const ends: number[] = [];
  for (let i = 0; i < text.length - 1; i++) {
    if (text[i] !== ' ') continue;
    const word = wordBefore(text, i);
    const bare = word.replace(TRAILING_CLOSERS, '');
    const mark = bare.slice(-1);
    if (!SENTENCE_MARK.test(mark)) continue;
    if (!OPENS_A_SENTENCE.test(text.slice(i + 1, i + 6))) continue;
    if (mark === '.' && endsAbbreviation(word)) continue;
    ends.push(i);
  }
  return ends;
};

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

const normalized = (text: string): string =>
  text.split(WHITESPACE).filter(Boolean).join(' ');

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
