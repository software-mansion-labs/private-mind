const CALCULATION_LINE =
  /^[\d\s.,+\-*/×÷()%^a-z]+=\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*$/gim;

export const calculatorResultsIn = (toolResults: string): number[] =>
  [...toolResults.matchAll(CALCULATION_LINE)]
    .map((match) => Number(match[1]))
    .filter(Number.isFinite);

const NUMBER_TOKEN = /\d(?:[\d\s.,'’]*\d)?/g;
const LATEX_SPACING = /\\[,;! ]|\{,\}|\{\.\}/g;
const GROUP_OF_THREE = /^\d{1,3}(?:[\s.,'’]\d{3})+$/;
const DECIMAL_TAIL = /^(.*\d)[.,](\d+)$/;

const withoutGrouping = (digits: string): number =>
  Number(digits.replace(/[\s.,'’]/g, ''));

const readingsOf = (token: string): number[] => {
  const compact = token.replace(/\s+/g, ' ').trim();
  const decimal = DECIMAL_TAIL.exec(compact);
  const asDecimal = decimal
    ? Number(`${withoutGrouping(decimal[1])}.${decimal[2]}`)
    : null;
  const asWhole =
    !decimal || GROUP_OF_THREE.test(compact) ? withoutGrouping(compact) : null;
  return [asDecimal, asWhole].filter(
    (value): value is number => value !== null && Number.isFinite(value)
  );
};

export const numbersWrittenIn = (answer: string): number[] =>
  (
    answer
      .replace(LATEX_SPACING, (spacing) => (spacing.includes(',') ? ',' : ' '))
      .match(NUMBER_TOKEN) ?? []
  ).flatMap(readingsOf);

const WORD_SCALES = [1, 1e3, 1e5, 1e6, 1e7, 1e9];
const RELATIVE_TOLERANCE = 0.005;
const SCALED_TOLERANCE = 0.02;
const ROUNDING_TOLERANCE = 0.5;

const statesResult = (written: number, result: number): boolean =>
  Math.abs(written - result) <= ROUNDING_TOLERANCE ||
  WORD_SCALES.some(
    (scale) =>
      Math.abs(written * scale - result) <=
      Math.abs(result) * (scale === 1 ? RELATIVE_TOLERANCE : SCALED_TOLERANCE)
  );

export const calculatorResultLeftOut = (
  answer: string,
  toolResults: string
): number | null => {
  const results = calculatorResultsIn(toolResults);
  if (results.length === 0) return null;
  const written = numbersWrittenIn(answer);
  const used = results.some((result) =>
    written.some((value) => statesResult(value, Math.abs(result)))
  );
  return used ? null : results[results.length - 1];
};

export const calculatorResultRetryPrompt = (result: number): string =>
  `Your answer does not give the result calculate returned: ${result}. ` +
  'Do not work the numbers out again yourself. Rewrite the answer around ' +
  `${result}, rounded sensibly, with its unit.`;
