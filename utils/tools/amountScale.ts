const SCALES: [RegExp, number][] = [
  [/lakh\s*crores?|lac\s*crores?|लाख\s*करोड़|لاکھ\s*کروڑ/iu, 1e12],
  [
    /\b(?:billions?|bn|arab)\b|अरब|ارب|mld|miliard\p{L}*|milliarde\p{L}*/iu,
    1e9,
  ],
  [/\b(?:crores?|cr)\b|करोड़|کروڑ/iu, 1e7],
  [/\b(?:millions?|mn)\b|मिलियन|ملین|mln|milion\p{L}*|million\p{L}*/iu, 1e6],
  [/\b(?:lakhs?|lacs?)\b|लाख|لاکھ/iu, 1e5],
  [/\b(?:thousand|k)\b|हज़ार|हजार|ہزار|tys\p{L}*|tausend/iu, 1e3],
];

export const scaleIn = (text: string): number =>
  SCALES.find(([pattern]) => pattern.test(text))?.[1] ?? 1;

export const withoutScale = (text: string): string =>
  SCALES.reduce((rest, [pattern]) => rest.replace(pattern, ' '), text)
    .replace(/\s+/g, ' ')
    .trim();

const INDIAN_OR_WESTERN_GROUPING = /^-?\d{1,3}(?:,\d{2,3})+(?:\.\d+)?$/;

export const withoutDigitGrouping = (text: string): string => {
  const compact = text.replace(/\s/g, '');
  return INDIAN_OR_WESTERN_GROUPING.test(compact)
    ? compact.replace(/,/g, '')
    : compact;
};

const SMALL_FOR_A_SCALED_ANSWER = 1e6;

export const scaleMissingNote = (
  question: string,
  passedScale: number,
  result: number
): string | null =>
  passedScale === 1 &&
  scaleIn(question) >= 1e6 &&
  Math.abs(result) < SMALL_FOR_A_SCALED_ANSWER
    ? 'Note: the question asks for an amount in millions or billions, but this result is small. If the amount you converted was written in crore, lakh, million or billion, call convert_units again with that word in value, for example value = "53,47,315 crore".'
    : null;
