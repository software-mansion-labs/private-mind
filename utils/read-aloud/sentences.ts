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
  'sra',
  'dra',
  'srta',
  'pág',
  'ej',
  'mme',
  'mlle',
  'env',
  'cf',
  'sig',
  'dott',
  'ecc',
  'pag',
  'ex',
]);

const WHITESPACE = /\s+/;
const SENTENCE_MARK = /[.!?…]/;
const TRAILING_CLOSERS = /["'”’»)\]}]+$/u;
const OPENS_A_SENTENCE = /^["'“‘«([¿¡]*\p{Lu}/u;
const DIGITS_ONLY = /^\d+$/;

export const wordBefore = (text: string, end: number): string => {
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

export const normalized = (text: string): string =>
  text.split(WHITESPACE).filter(Boolean).join(' ');
