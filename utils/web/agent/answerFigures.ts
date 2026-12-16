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

const GROUPED_NUMBER =
  /\d{1,3}(?:[,.\s]\d{2,3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g;

const CALCULATOR_RESULT = /^[\d\s.,+\-*/×÷()%^]+=\s*(-?\d+(?:\.\d+)?)\s*$/gm;

const calculatedAmounts = (evidence: string): number[] =>
  [...evidence.matchAll(CALCULATOR_RESULT)].map((match) =>
    Math.abs(Number(match[1]))
  );

const MINOR_UNIT_PRICE =
  /(\d+(?:[.,]\d+)?)\s*(?:cents?|ct|paise|pais[ae]|groszy|grosze|gr)(?![\p{L}])/giu;

const minorUnitPrices = (text: string): number[] =>
  [...text.matchAll(MINOR_UNIT_PRICE)].map(
    (match) => Number(match[1].replace(',', '.')) / MINOR_UNITS_PER_MAJOR
  );

const PRICE_WORD =
  /\b(?:prices?|costs?|fares?|fees?|tariffs?|preis\p{L}*|kosten|tarif\p{L}*|cen[ayi]|koszt\p{L}*|op[łl]at\p{L}*|bilet\p{L}*)\b|किराया|कीमत|मूल्य|शुल्क|قیمت|کرایہ|فیس/iu;
const MIN_PLAIN_PRICE = 10;

const plainNumbersOnPriceLines = (evidence: string): number[] =>
  evidence
    .split('\n')
    .filter((line) => PRICE_WORD.test(line))
    .flatMap((line) => line.match(GROUPED_NUMBER) ?? [])
    .map((token) => normalizeFigure(token))
    .filter(
      (value): value is number => value !== null && value >= MIN_PLAIN_PRICE
    );

const backedAmounts = (evidence: string): number[] => [
  ...extractCurrencyFigures(collapseSpaces(evidence)),
  ...evidence.split('\n').flatMap(extractCurrencyFigures),
  ...calculatedAmounts(evidence),
  ...plainNumbersOnPriceLines(evidence),
  ...minorUnitPrices(evidence),
];

const MAX_MULTIPLIER = 100_000;
const MONTHS_IN_YEAR = 12;
const MINOR_UNITS_PER_MAJOR = 100;
const PLAIN_NUMBER = /\d+(?:[.,]\d+)?/g;

const multipliersIn = (text: string): number[] =>
  [...text.matchAll(PLAIN_NUMBER)]
    .map((match) => Number(match[0].replace(',', '.')))
    .filter(
      (value) => Number.isInteger(value) && value > 1 && value <= MAX_MULTIPLIER
    );

const backedMinorUnitPrices = (answer: string, evidence: string): number[] => {
  const backed = minorUnitPrices(evidence);
  return minorUnitPrices(answer).filter((value) =>
    backed.some((figure) => Math.abs(value - figure) < SAME_AMOUNT_TOLERANCE)
  );
};

const perYearAndMonth = (value: number): number[] => [
  value,
  value * MONTHS_IN_YEAR,
  value / MONTHS_IN_YEAR,
];

const workedOutFrom = (operands: number[], multipliers: number[]): number[] => {
  const pairs = operands.flatMap((first, index) =>
    operands
      .slice(index + 1)
      .flatMap((second) => [Math.abs(first - second), first + second])
  );
  const bases = [...operands, ...pairs];
  return [
    ...bases,
    ...bases.flatMap((base) => multipliers.map((factor) => base * factor)),
  ].flatMap(perYearAndMonth);
};

export const pricesMissingFromEvidence = (
  answer: string,
  evidence: string,
  question = ''
): string[] => {
  const tokens = extractCurrencyTokens(collapseSpaces(answer));
  if (tokens.length === 0) return [];
  const backed = backedAmounts(evidence);
  const isBacked = (value: number): boolean =>
    backed.some((figure) => matches(value, figure));
  const statedBacked = tokens.flatMap(amountsOf).filter(isBacked);
  const workedOut = workedOutFrom(
    [...new Set([...statedBacked, ...backedMinorUnitPrices(answer, evidence)])],
    [...new Set(multipliersIn(`${question} ${answer}`))]
  );
  return tokens.filter((token) => {
    const stated = amountsOf(token);
    if (stated.length === 0) return false;
    return !stated.some(
      (value) =>
        isBacked(value) || workedOut.some((figure) => matches(value, figure))
    );
  });
};

export const textHoldsPrice = (text: string, value: number): boolean =>
  backedAmounts(text).some((figure) => matches(value, figure));

export const pricesIn = (text: string): number[] =>
  extractCurrencyTokens(collapseSpaces(text)).flatMap(amountsOf);

const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s+/;
const SENTENCE = /(?:[^.!?।۔]|[.!?](?=\S))+(?:[.!?।۔]+|$)/g;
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

const REDUCED_LABEL =
  /\b(?:ulgow\p{L}*|reduced|concessions?|student\p{L}*|seniors?|child(?:ren)?|kids?|youth|ermäßigt\p{L}*|ermässigt\p{L}*|réduit\p{L}*|reducid\p{L}*)\b|रियायती/giu;
const FULL_LABEL =
  /\b(?:normaln\p{L}*|normal|regular|full|adults?|standard|general|erwachsene\p{L}*|regulär\p{L}*|plein\p{L}*)\b|सामान्य/giu;
const LABELLED_AMOUNT_WINDOW = 40;

const ANY_PRICE_LABEL = new RegExp(
  `${REDUCED_LABEL.source}|${FULL_LABEL.source}`,
  'iu'
);

const untilNextLabel = (window: string): string => {
  const next = ANY_PRICE_LABEL.exec(window);
  return next ? window.slice(0, next.index) : window;
};

const amountsAfter = (text: string, label: RegExp): number[] =>
  [...text.matchAll(label)].flatMap((match) =>
    extractCurrencyFigures(
      untilNextLabel(
        text.slice(
          match.index! + match[0].length,
          match.index! + match[0].length + LABELLED_AMOUNT_WINDOW
        )
      )
    )
  );

const mentions = (text: string, label: RegExp): boolean =>
  new RegExp(label.source, 'iu').test(text);

export const reducedPricesGivenAsFull = (
  answer: string,
  evidence: string,
  question: string
): string[] => {
  if (mentions(question, REDUCED_LABEL) || mentions(answer, REDUCED_LABEL)) {
    return [];
  }
  const flat = collapseSpaces(evidence);
  const reduced = amountsAfter(flat, REDUCED_LABEL);
  const full = amountsAfter(flat, FULL_LABEL);
  if (reduced.length === 0 || full.length === 0) return [];
  return extractCurrencyTokens(collapseSpaces(answer)).filter((token) =>
    amountsOf(token).some(
      (value) =>
        reduced.some((figure) => matches(value, figure)) &&
        !full.some((figure) => matches(value, figure))
    )
  );
};
