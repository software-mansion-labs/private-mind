const VOWELS: Record<string, string> = {
  अ: 'a',
  आ: 'a',
  इ: 'i',
  ई: 'i',
  उ: 'u',
  ऊ: 'u',
  ऋ: 'ri',
  ए: 'e',
  ऐ: 'ai',
  ओ: 'o',
  औ: 'au',
};

const VOWEL_SIGNS: Record<string, string> = {
  'ा': 'a',
  'ि': 'i',
  'ी': 'i',
  'ु': 'u',
  'ू': 'u',
  'ृ': 'ri',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
};

const CONSONANTS: Record<string, string> = {
  क: 'k',
  ख: 'kh',
  ग: 'g',
  घ: 'gh',
  ङ: 'n',
  च: 'ch',
  छ: 'chh',
  ज: 'j',
  झ: 'jh',
  ञ: 'n',
  ट: 't',
  ठ: 'th',
  ड: 'd',
  ढ: 'dh',
  ण: 'n',
  त: 't',
  थ: 'th',
  द: 'd',
  ध: 'dh',
  न: 'n',
  प: 'p',
  फ: 'f',
  ब: 'b',
  भ: 'bh',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  व: 'v',
  श: 'sh',
  ष: 'sh',
  स: 's',
  ह: 'h',
};

const NASALS: Record<string, string> = { 'ं': 'n', 'ँ': 'n', 'ः': 'h' };
const VIRAMA = '्';
const NUKTA = '़';
const DEVANAGARI = /[ऀ-ॿ]/;

const endsTheWord = (next: string | undefined): boolean =>
  next === undefined || !DEVANAGARI.test(next);

const romanizeWord = (chars: string[]): string => {
  let latin = '';
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index];
    const consonant = CONSONANTS[char];
    if (consonant === undefined) {
      latin += VOWELS[char] ?? NASALS[char] ?? (char === NUKTA ? '' : char);
      continue;
    }
    latin += consonant;
    let next = chars[index + 1];
    if (next === NUKTA) {
      index += 1;
      next = chars[index + 1];
    }
    if (next === VIRAMA) {
      index += 1;
    } else if (next !== undefined && VOWEL_SIGNS[next] !== undefined) {
      latin += VOWEL_SIGNS[next];
      index += 1;
    } else if (!endsTheWord(next)) {
      latin += 'a';
    }
  }
  return latin;
};

export const devanagariToLatin = (text: string): string =>
  DEVANAGARI.test(text) ? romanizeWord([...text]) : text;
