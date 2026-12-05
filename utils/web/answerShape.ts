import { extractQueryTerms, foldForMatching } from '../queryTerms';
import type { WebSearchResult } from './types';

export type AnswerShape = 'year';

const ASKS_FOR_A_YEAR =
  /(?<![\p{L}])(?:(?:what|which)\s+year|in\s+what\s+year|w\s+kt[oó]rym\s+roku|kt[oó]rego\s+roku|(?:in\s+)?welche[ms]?\s+jahr|en\s+qu[eé]\s+a[nñ]o|en\s+quelle\s+ann[eé]e|in\s+che\s+anno)(?![\p{L}])|किस\s+(?:साल|वर्ष|सन)|कौन\s+से\s+(?:साल|वर्ष)|کس\s+سال/iu;
const ASKS_FOR_A_FULL_DATE =
  /(?<![\p{L}])(?:what\s+day,?\s+month,?\s+and\s+year|on\s+what\s+date|kt[oó]rego\s+dnia)(?![\p{L}])/iu;
const YEAR = /(?<![\p{N}.,])(?:1[0-9]{3}|20[0-9]{2})(?![\p{N}]|[.,]\p{N})/u;
const SENTENCE_BREAK = /(?<=[.!?।])\s+|\n+/u;
const MIN_TERMS_BESIDE_ANSWER = 2;

export const expectedAnswerShape = (question: string): AnswerShape | null =>
  ASKS_FOR_A_YEAR.test(question) || ASKS_FOR_A_FULL_DATE.test(question)
    ? 'year'
    : null;

const termsOf = (questions: string[]): string[] => [
  ...new Set(questions.flatMap((question) => [...extractQueryTerms(question)])),
];

const sentenceHoldsAnswer = (sentence: string, terms: string[]): boolean => {
  if (!YEAR.test(sentence)) return false;
  const folded = foldForMatching(sentence);
  const needed = Math.min(MIN_TERMS_BESIDE_ANSWER, terms.length);
  let found = 0;
  for (const term of terms) {
    if (folded.includes(term) && ++found >= needed) return true;
  }
  return needed === 0;
};

export const pagesHoldAnswerShape = (
  results: WebSearchResult[],
  shape: AnswerShape,
  questions: string[]
): boolean => {
  if (shape !== 'year') return true;
  const terms = termsOf(questions).map(foldForMatching);
  return results.some((result) =>
    `${result.snippet ?? ''}\n${result.content ?? ''}`
      .split(SENTENCE_BREAK)
      .some((sentence) => sentenceHoldsAnswer(sentence, terms))
  );
};

export const refinedKeywordQuery = (
  question: string,
  maxTerms: number
): string => [...extractQueryTerms(question)].slice(0, maxTerms).join(' ');
