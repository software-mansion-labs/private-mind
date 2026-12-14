import { extractCurrencyTokens } from '../figureGrounding';
import { foldForMatching } from '../../queryTerms';

const TITLE_MIN_CHARS = 3;
const TITLE_MAX_CHARS = 40;
const TITLE_MAX_WORDS = 5;
const BOILERPLATE_MIN_REPEATS = 3;
const TITLE_REACH_LINES = 8;
const TITLES_KEPT = 2;
const ENDS_LIKE_PROSE = /[:.!?,;]$/;
const STARTS_CAPITALISED = /^\p{Lu}/u;
const TITLE_JOINER = ' › ';
const LABEL_SEPARATOR = ' — ';

const countRepeats = (lines: string[]): Map<string, number> => {
  const repeats = new Map<string, number>();
  for (const line of lines) {
    const key = foldForMatching(line);
    repeats.set(key, (repeats.get(key) ?? 0) + 1);
  }
  return repeats;
};

const isSectionTitle = (line: string, repeats: Map<string, number>): boolean =>
  line.length >= TITLE_MIN_CHARS &&
  line.length <= TITLE_MAX_CHARS &&
  !/\d/.test(line) &&
  STARTS_CAPITALISED.test(line) &&
  !ENDS_LIKE_PROSE.test(line) &&
  line.split(/\s+/).length <= TITLE_MAX_WORDS &&
  (repeats.get(foldForMatching(line)) ?? 0) < BOILERPLATE_MIN_REPEATS;

export const labelPricesWithSection = (text: string): string => {
  const lines = text.split('\n').map((line) => line.trim());
  const repeats = countRepeats(lines);
  let titles: { text: string; at: number }[] = [];
  return lines
    .map((line, index) => {
      if (isSectionTitle(line, repeats)) {
        titles.push({ text: line, at: index });
        return line;
      }
      const near = titles
        .filter((title) => index - title.at <= TITLE_REACH_LINES)
        .slice(-TITLES_KEPT);
      if (near.length === 0 || extractCurrencyTokens(line).length === 0) {
        return line;
      }
      titles = [];
      return `${near.map((title) => title.text).join(TITLE_JOINER)}${LABEL_SEPARATOR}${line}`;
    })
    .join('\n');
};
