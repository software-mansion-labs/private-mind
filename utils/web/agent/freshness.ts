import type { WebSearchResult } from '../types';

const CURRENT_STATE_CUE =
  /\b(?:current(?:ly)?|latest|newest|right now|at the moment|as of today|today|aktuell\p{L}*|derzeit\p{L}*|momentan|neueste\p{L}*|heute|obecn\p{L}*|aktualn\p{L}*|teraz|najnowsz\p{L}*|dzisiaj|dzi[sś])\b|वर्तमान|मौजूदा|अभी|इस समय|नवीनतम|ताज़ा|आज|موجودہ|اس وقت|ابھی|تازہ ترین|آج/iu;

const ASKS_WHO_HOLDS =
  /\bwho(?:'s| is| are)\b|\bwer ist\b|\bkto (?:jest|to)\b|कौन (?:है|हैं)|کون (?:ہے|ہیں)/iu;

const OFFICE_OR_ROLE =
  /\b(?:president|prime minister|chancellor|minister|chief justice|cji|chief minister|governor|mayor|ceo|chairman|captain|coach|army chief|pope|king|queen|(?:bundes)?präsident\p{L}*|(?:bundes)?kanzler\p{L}*|minister\p{L}*|trainer|kapitän|prezydent\p{L}*|premier\p{L}*|kapitan\p{L}*|trener\p{L}*|prezes\p{L}*)\b|प्रधानमंत्री|प्रधान मंत्री|राष्ट्रपति|मुख्य न्यायाधीश|मुख्यमंत्री|कप्तान|राज्यपाल|अध्यक्ष|وزیراعظم|وزیر اعظم|صدر|چیف جسٹس|کپتان|آرمی چیف|گورنر/iu;

export const asksForCurrentState = (question: string): boolean =>
  CURRENT_STATE_CUE.test(question) ||
  (ASKS_WHO_HOLDS.test(question) && OFFICE_OR_ROLE.test(question));

const DEVANAGARI_ZERO = 0x0966;
const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0;

const withAsciiDigits = (text: string): string =>
  text.replace(/[०-९٠-٩۰-۹]/g, (digit) => {
    const code = digit.charCodeAt(0);
    const zero = [
      DEVANAGARI_ZERO,
      ARABIC_INDIC_ZERO,
      EXTENDED_ARABIC_INDIC_ZERO,
    ].find((start) => code >= start && code < start + 10);
    return zero === undefined ? digit : String(code - zero);
  });

const YEAR = /(?<!\d)(?:19|20)\d{2}(?!\d)/g;

export const yearsIn = (text: string): number[] =>
  (withAsciiDigits(text).match(YEAR) ?? []).map(Number);

const mentionsYear = (result: WebSearchResult, year: number): boolean =>
  result.publishedAt?.startsWith(String(year)) === true ||
  yearsIn(
    [result.title, result.url, result.snippet, result.content ?? ''].join(' ')
  ).includes(year);

const freshnessTier = (
  result: WebSearchResult,
  currentYear: number
): number => {
  if (mentionsYear(result, currentYear)) return 0;
  return mentionsYear(result, currentYear - 1) ? 1 : 2;
};

export const freshestFirst = (
  results: WebSearchResult[],
  currentYear: number
): WebSearchResult[] =>
  results
    .map((result, index) => ({
      result,
      index,
      tier: freshnessTier(result, currentYear),
    }))
    .sort((a, b) => a.tier - b.tier || a.index - b.index)
    .map(({ result }) => result);

const YEAR_TEXT = '((?:19|20)\\d{2})';
const AS_OF_PATTERNS = [
  new RegExp(`\\bas of\\b[^\\n]{0,24}?${YEAR_TEXT}`, 'iu'),
  new RegExp(`\\b(?:last )?updated\\b[^\\n]{0,24}?${YEAR_TEXT}`, 'iu'),
  new RegExp(`\\bstand\\b:?[^\\n]{0,24}?${YEAR_TEXT}`, 'iu'),
  new RegExp(`\\bstan na\\b[^\\n]{0,24}?${YEAR_TEXT}`, 'iu'),
  new RegExp(
    `${YEAR_TEXT}[^।.\\n]{0,24}?(?:के हिसाब से|के अनुसार|तक की स्थिति)`,
    'u'
  ),
  new RegExp(`${YEAR_TEXT}[^۔.\\n]{0,24}?(?:کے مطابق|تک کی صورتحال)`, 'u'),
];

const MONTH_NAME =
  '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const DATELINE = new RegExp(
  `(?:\\b\\d{1,2}[ -]${MONTH_NAME}[ ,-]+|\\b${MONTH_NAME} \\d{1,2},? )${YEAR_TEXT}\\b`,
  'iu'
);
const DATELINE_HEAD_CHARS = 200;

export const statedAsOfYear = (pageText: string): number | null => {
  const text = withAsciiDigits(pageText);
  const dateline = DATELINE.exec(text.slice(0, DATELINE_HEAD_CHARS))?.[1];
  const years = [
    ...AS_OF_PATTERNS.map((pattern) => pattern.exec(text)?.[1]),
    dateline,
  ]
    .filter((year): year is string => year !== undefined)
    .map(Number);
  return years.length > 0 ? Math.max(...years) : null;
};

const OUTDATED_AFTER_YEARS = 2;

export const outdatedPageNote = (
  pageText: string,
  currentYear: number
): string | null => {
  const asOf = statedAsOfYear(pageText);
  return asOf !== null && currentYear - asOf >= OUTDATED_AFTER_YEARS
    ? `Note: this page says it is as of ${asOf}, and it is ${currentYear} now, so what it calls current may be outdated. Do not answer who or what is current from this page: open a different, newer result first.`
    : null;
};

export const withoutPastYears = (
  query: string,
  question: string,
  currentYear: number
): string => {
  const asked = new Set(yearsIn(question));
  const kept = withAsciiDigits(query)
    .replace(YEAR, (year) =>
      Number(year) < currentYear && !asked.has(Number(year)) ? '' : year
    )
    .replace(/\s+/g, ' ')
    .trim();
  return kept || query;
};
