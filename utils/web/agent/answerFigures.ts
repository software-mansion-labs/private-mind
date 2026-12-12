import {
  extractCurrencyFigures,
  extractCurrencyTokens,
  normalizeFigure,
} from '../figureGrounding';

const SAME_AMOUNT_TOLERANCE = 0.005;
const ROUNDED_AMOUNT_TOLERANCE = 1;

const collapseSpaces = (text: string): string => text.replace(/\s+/g, ' ');

const amountsOf = (token: string): number[] => {
  const whole = normalizeFigure(token);
  const lastGroup = /\d[\d.,]*\D*$/.exec(token.replace(/^\D+/, ''));
  const trailing =
    lastGroup && /\d\s+\d/.test(token) ? normalizeFigure(lastGroup[0]) : null;
  return [whole, trailing].filter(
    (value): value is number => value !== null && value > 0
  );
};

const matches = (stated: number, backed: number): boolean =>
  Math.abs(stated - backed) < SAME_AMOUNT_TOLERANCE ||
  (Number.isInteger(stated) &&
    Math.abs(stated - backed) < ROUNDED_AMOUNT_TOLERANCE);

const backedAmounts = (evidence: string): number[] => [
  ...extractCurrencyFigures(collapseSpaces(evidence)),
  ...evidence.split('\n').flatMap(extractCurrencyFigures),
];

export const pricesMissingFromEvidence = (
  answer: string,
  evidence: string
): string[] => {
  const tokens = extractCurrencyTokens(collapseSpaces(answer));
  if (tokens.length === 0) return [];
  const backed = backedAmounts(evidence);
  return tokens.filter((token) => {
    const stated = amountsOf(token);
    if (stated.length === 0) return false;
    return !stated.some((value) =>
      backed.some((figure) => matches(value, figure))
    );
  });
};

export const textHoldsPrice = (text: string, value: number): boolean =>
  backedAmounts(text).some((figure) => matches(value, figure));

export const pricesIn = (text: string): number[] =>
  extractCurrencyTokens(collapseSpaces(text)).flatMap(amountsOf);

const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s+/;
const SENTENCE = /[^.!?]+(?:[.!?]+(?!\d)|$)/g;
const MIN_KEPT_CHARS = 20;

const holdsAny = (text: string, tokens: string[]): boolean =>
  tokens.some((token) => collapseSpaces(text).includes(token));

const lineWithout = (line: string, tokens: string[]): string | null => {
  if (!holdsAny(line, tokens)) return line;
  if (LIST_ITEM.test(line)) return null;
  const kept = (line.match(SENTENCE) ?? [line]).filter(
    (sentence) => !holdsAny(sentence, tokens)
  );
  return kept.length > 0 ? kept.join('').trim() : null;
};

export const withoutUnbackedPrices = (
  answer: string,
  unbacked: string[]
): string => {
  if (unbacked.length === 0) return answer;
  const kept = answer
    .split('\n')
    .map((line) => lineWithout(line, unbacked))
    .filter((line): line is string => line !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return kept.length >= MIN_KEPT_CHARS ? kept : answer;
};
