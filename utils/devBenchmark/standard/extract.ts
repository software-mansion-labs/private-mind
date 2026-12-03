import { stripThinkBlocks } from '../../thinking';

const DEVANAGARI_ZERO = 0x0966;
const NUMBER_TOLERANCE = 1e-6;

const ANSWER_MARKER =
  /(?:final answer|the answer|answer|antwort|odpowied[zź]|उत्तर|जवाब)\s*(?:is|ist|to|है|:|=|-|–)*\s*/gi;
const NUMBER_TOKEN =
  /-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:[.,]\d+)?|-?\.\d+/g;
const MARKDOWN_NOISE = /[*_`~#>]+/g;
const LETTER_AFTER_MARKER =
  /(?:[Aa]nswer|[Aa]ntwort|[Oo]ption|[Cc]hoice|[Ll]etter|[Oo]dpowied[zź]|उत्तर)\s*(?:is|ist|to|है|:|=|-|–|\s)*\s*[([]?\s*([A-H])(?![A-Za-zÀ-ɏ])/g;
const LEADING_LETTER = /^\s*[([]?([A-H])(?:[)\].:]|[ \t]*(?:\n|$))/;

export const visibleAnswer = (text: string): string =>
  stripThinkBlocks(text).replace(MARKDOWN_NOISE, '').trim();

const toAsciiDigits = (text: string): string =>
  text.replace(/[०-९]/g, (digit) =>
    String(digit.charCodeAt(0) - DEVANAGARI_ZERO)
  );

export const parseNumberToken = (token: string): number | null => {
  const withThousands = /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(token);
  const value = Number(
    withThousands ? token.replace(/,/g, '') : token.replace(',', '.')
  );
  return Number.isFinite(value) ? value : null;
};

const numbersIn = (text: string): number[] =>
  (toAsciiDigits(text).match(NUMBER_TOKEN) ?? []).flatMap((token) => {
    const value = parseNumberToken(token);
    return value === null ? [] : [value];
  });

export const extractNumber = (text: string): number | null => {
  const visible = toAsciiDigits(visibleAnswer(text));
  const markers = [...visible.matchAll(ANSWER_MARKER)];
  const lastMarker = markers.at(-1);
  if (lastMarker && lastMarker.index !== undefined) {
    const after = visible.slice(lastMarker.index + lastMarker[0].length);
    const first = numbersIn(after)[0];
    if (first !== undefined) return first;
  }
  return numbersIn(visible).at(-1) ?? null;
};

export const numbersMatch = (
  actual: number | null,
  expected: number
): boolean => actual !== null && Math.abs(actual - expected) < NUMBER_TOLERANCE;

const normalizeChoice = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const letterOfOnlyMatchingChoice = (
  answer: string,
  choices: string[]
): string | null => {
  const said = normalizeChoice(answer);
  if (!said) return null;
  const hits = choices.flatMap((choice, at) => {
    const wanted = normalizeChoice(choice);
    return wanted && said.includes(wanted) ? [at] : [];
  });
  return hits.length === 1 ? String.fromCharCode(65 + hits[0]!) : null;
};

export const extractLetter = (
  text: string,
  options: string[],
  choices: string[] = []
): string | null => {
  const visible = visibleAnswer(text);
  const allowed = new Set(options);
  const accept = (letter: string | undefined): string | null =>
    letter && allowed.has(letter) ? letter : null;
  const marked = [...visible.matchAll(LETTER_AFTER_MARKER)].at(-1);
  const fromMarker = accept(marked?.[1]);
  if (fromMarker) return fromMarker;
  const leading = accept(visible.match(LEADING_LETTER)?.[1]);
  if (leading) return leading;
  return letterOfOnlyMatchingChoice(visible, choices);
};

const normalizeFact = (text: string): string =>
  text.toLowerCase().replace(MARKDOWN_NOISE, '').replace(/\s+/g, ' ');

export const containsFact = (text: string, expected: string): boolean =>
  normalizeFact(visibleAnswer(text)).includes(normalizeFact(expected));

export const optionLetters = (count: number): string[] =>
  Array.from({ length: count }, (_, at) => String.fromCharCode(65 + at));
