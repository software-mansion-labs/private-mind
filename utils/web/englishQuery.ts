import { detectQuestionLanguage } from '../questionLanguage';
import { WEB_QUERY_MAX_CHARS } from '../../constants/web';
import type { QueryRewriteFn } from './buildSearchQuery';

const ENGLISH_QUERY_PROMPT =
  "Write an English web search query for the user's question. Keep every name, title and number. Reply with the query only, on one line.";
const LATIN_ONLY = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{S}]+$/u;
const LABEL = /^(?:english\s+)?(?:search\s+)?query\s*:\s*/iu;
const WRAPPING_QUOTES = /^["'“”„`]+|["'“”`]+$/gu;
const MIN_QUERY_CHARS = 3;
const STRUCTURED_OUTPUT = /[{}[\]<>]/u;

export const needsEnglishQuery = (question: string): boolean => {
  const code = detectQuestionLanguage(question)?.code;
  return !!code && code !== 'en';
};

const firstLineOf = (text: string): string =>
  text
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean) ?? '';

const endsItsFirstLine = (text: string): boolean =>
  text.trim().length > 0 && /\S[^\n]*\n/u.test(text);

export const cleanEnglishQuery = (raw: string): string | null => {
  const query = firstLineOf(raw)
    .replace(LABEL, '')
    .replace(WRAPPING_QUOTES, '')
    .trim();
  if (query.length < MIN_QUERY_CHARS || query.length > WEB_QUERY_MAX_CHARS) {
    return null;
  }
  if (STRUCTURED_OUTPUT.test(query)) return null;
  return LATIN_ONLY.test(query) ? query : null;
};

export const englishQueryFor = async (
  question: string,
  generate: QueryRewriteFn
): Promise<string | null> => {
  if (!needsEnglishQuery(question)) return null;
  try {
    const raw = await generate(
      [
        { role: 'system', content: ENGLISH_QUERY_PROMPT },
        { role: 'user', content: question },
      ],
      { isComplete: endsItsFirstLine }
    );
    return cleanEnglishQuery(raw);
  } catch {
    return null;
  }
};
