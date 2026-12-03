import { stripThinkBlocks } from '../../thinking';
import type { IfevalInstruction } from './types';

export interface InstructionOutcome {
  id: string;
  ok: boolean;
}

type Kwargs = Record<string, unknown>;
type InstructionCheck = (response: string, kwargs: Kwargs) => boolean;

const WORD = /[\p{L}\p{N}_]+/gu;
const SENTENCE_BOUNDARY = /(?<=[.!?])\s+/;
const PARAGRAPH_DIVIDER = /\s?\*\*\*\s?/;
const STAR_BULLET = /^\s*\*[^*].*$/gm;
const DASH_BULLET = /^\s*-.*$/gm;
const PLACEHOLDER = /\[.*?\]/g;
const SINGLE_STAR_HIGHLIGHT = /\*[^\n*]*\*/g;
const DOUBLE_STAR_HIGHLIGHT = /\*\*[^\n*]*\*\*/g;
const TITLE = /<<[^\n]+>>/g;
const JSON_FENCE_START = /^\s*```(?:json)?\s*/i;
const JSON_FENCE_END = /\s*```\s*$/;

const text = (kwargs: Kwargs, key: string): string => String(kwargs[key] ?? '');
const count = (kwargs: Kwargs, key: string): number => Number(kwargs[key] ?? 0);

const meetsRelation = (
  actual: number,
  relation: unknown,
  expected: number
): boolean =>
  relation === 'less than' ? actual < expected : actual >= expected;

const escapeForPattern = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const occurrences = (response: string, keyword: string): number =>
  response.match(new RegExp(escapeForPattern(keyword), 'gi'))?.length ?? 0;

export const wordCount = (response: string): number =>
  response.match(WORD)?.length ?? 0;

export const sentenceCount = (response: string): number =>
  response
    .trim()
    .split(SENTENCE_BOUNDARY)
    .filter((sentence) => sentence.trim()).length;

export const paragraphCountByDivider = (response: string): number | null => {
  const parts = response.split(PARAGRAPH_DIVIDER);
  let paragraphs = parts.length;
  for (const [at, part] of parts.entries()) {
    if (part.trim()) continue;
    if (at === 0 || at === parts.length - 1) paragraphs -= 1;
    else return null;
  }
  return paragraphs;
};

const bulletCount = (response: string): number =>
  (response.match(STAR_BULLET)?.length ?? 0) +
  (response.match(DASH_BULLET)?.length ?? 0);

const highlightCount = (response: string): number =>
  [
    ...(response.match(SINGLE_STAR_HIGHLIGHT) ?? []).map((item) =>
      item.replace(/^\*+|\*+$/g, '')
    ),
    ...(response.match(DOUBLE_STAR_HIGHLIGHT) ?? []).map((item) =>
      item.replace(/^\*\*|\*\*$/g, '')
    ),
  ].filter((inner) => inner.trim()).length;

const capitalWordCount = (response: string): number =>
  (response.match(WORD) ?? []).filter(
    (word) => /\p{L}/u.test(word) && word === word.toUpperCase()
  ).length;

const isJson = (response: string): boolean => {
  const body = response
    .replace(JSON_FENCE_START, '')
    .replace(JSON_FENCE_END, '');
  try {
    JSON.parse(body.trim());
    return true;
  } catch {
    return false;
  }
};

const quoted = (response: string): boolean => {
  const trimmed = response.trim();
  return trimmed.length > 1 && trimmed.startsWith('"') && trimmed.endsWith('"');
};

const endsWithPhrase = (response: string, phrase: string): boolean =>
  response
    .trim()
    .replace(/^"+|"+$/g, '')
    .toLowerCase()
    .endsWith(phrase.trim().toLowerCase());

const hasTitle = (response: string): boolean =>
  (response.match(TITLE) ?? []).some((title) =>
    title.replace(/^<<|>>$/g, '').trim()
  );

const containsWord = (response: string, word: string): boolean =>
  new RegExp(`\\b${escapeForPattern(word)}\\b`, 'i').test(response);

export const INSTRUCTION_CHECKS: Record<string, InstructionCheck> = {
  'punctuation:no_comma': (response) => !response.includes(','),
  'change_case:english_lowercase': (response) =>
    response === response.toLowerCase(),
  'change_case:english_capital': (response) =>
    response === response.toUpperCase(),
  'change_case:capital_word_frequency': (response, kwargs) =>
    meetsRelation(
      capitalWordCount(response),
      kwargs.capital_relation,
      count(kwargs, 'capital_frequency')
    ),
  'length_constraints:number_words': (response, kwargs) =>
    meetsRelation(
      wordCount(response),
      kwargs.relation,
      count(kwargs, 'num_words')
    ),
  'length_constraints:number_sentences': (response, kwargs) =>
    meetsRelation(
      sentenceCount(response),
      kwargs.relation,
      count(kwargs, 'num_sentences')
    ),
  'length_constraints:number_paragraphs': (response, kwargs) =>
    paragraphCountByDivider(response) === count(kwargs, 'num_paragraphs'),
  'detectable_format:number_bullet_lists': (response, kwargs) =>
    bulletCount(response) === count(kwargs, 'num_bullets'),
  'detectable_format:json_format': isJson,
  'detectable_format:title': hasTitle,
  'detectable_format:number_highlighted_sections': (response, kwargs) =>
    highlightCount(response) >= count(kwargs, 'num_highlights'),
  'detectable_content:number_placeholders': (response, kwargs) =>
    (response.match(PLACEHOLDER)?.length ?? 0) >=
    count(kwargs, 'num_placeholders'),
  'keywords:existence': (response, kwargs) =>
    ((kwargs.keywords as string[] | undefined) ?? []).every(
      (keyword) => occurrences(response, keyword) > 0
    ),
  'keywords:forbidden_words': (response, kwargs) =>
    !((kwargs.forbidden_words as string[] | undefined) ?? []).some((word) =>
      containsWord(response, word)
    ),
  'keywords:frequency': (response, kwargs) =>
    meetsRelation(
      occurrences(response, text(kwargs, 'keyword')),
      kwargs.relation,
      count(kwargs, 'frequency')
    ),
  'startend:end_checker': (response, kwargs) =>
    endsWithPhrase(response, text(kwargs, 'end_phrase')),
  'startend:quotation': quoted,
};

export const SUPPORTED_INSTRUCTIONS = Object.keys(INSTRUCTION_CHECKS);

export const checkInstruction = (
  instruction: IfevalInstruction,
  response: string
): InstructionOutcome => {
  const check = INSTRUCTION_CHECKS[instruction.id];
  return {
    id: instruction.id,
    ok: check ? check(response, instruction.kwargs) : false,
  };
};

export const failedInstructions = (
  instructions: IfevalInstruction[],
  answer: string
): string[] => {
  const response = stripThinkBlocks(answer).trim();
  return instructions
    .map((instruction) => checkInstruction(instruction, response))
    .filter((outcome) => !outcome.ok)
    .map((outcome) => outcome.id);
};
