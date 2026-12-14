import {
  LIVE_CLAUSE_MIN_CHARACTERS,
  LIVE_SEGMENT_MIN_CHARACTERS,
  LIVE_UNBROKEN_MAX_CHARACTERS,
} from '../../constants/read-aloud';
import type {
  ReadAloudQuality,
  ReadAloudQualityChoice,
} from '../../constants/read-aloud';
import { sentenceEnds } from './sentences';

export interface LiveSegment {
  text: string;
  spokenCharacters: number;
}

const CLAUSE_BREAK = /[,;:] /g;
const OPENER_CLAUSE_MIN_CHARACTERS = 12;
const OPENER_WORDS = 5;

export type LiveOpener = 'sentence' | 'words';

export const QUICK_OPENER_MAX_FACTOR = 0.4;

export const LIVE_FAST_ABOVE_FACTOR = 0.5;

export const LIVE_KEEPS_UP_MAX_FACTOR = 0.8;

export const liveSpeechKeepsUp = (liveFactor: number | undefined): boolean =>
  liveFactor === undefined || liveFactor <= LIVE_KEEPS_UP_MAX_FACTOR;

export const liveQualityFor = (
  choice: ReadAloudQualityChoice,
  quality: ReadAloudQuality,
  liveFactor: number | null
): ReadAloudQuality =>
  choice === 'auto' &&
  liveFactor !== null &&
  liveFactor > LIVE_FAST_ABOVE_FACTOR
    ? 'fast'
    : quality;

export const openerForSpeed = (factor: number | null): LiveOpener =>
  factor !== null && factor <= QUICK_OPENER_MAX_FACTOR ? 'words' : 'sentence';

const firstClauseBreak = (text: string): number | null => {
  for (const match of text.matchAll(CLAUSE_BREAK)) {
    if (match.index >= OPENER_CLAUSE_MIN_CHARACTERS) return match.index + 1;
  }
  return null;
};

const endOfWord = (text: string, words: number): number | null => {
  let seen = 0;
  for (const match of text.matchAll(/\S+(?=\s)/g)) {
    seen += 1;
    if (seen === words) return match.index + match[0].length;
  }
  return null;
};

const earliestOpenerEnd = (
  text: string,
  sentenceEnd: number | undefined
): number | undefined => {
  const candidates = [
    sentenceEnd,
    firstClauseBreak(text),
    endOfWord(text, OPENER_WORDS),
  ].filter((end): end is number => end !== null && end !== undefined);
  return candidates.length ? Math.min(...candidates) : undefined;
};

const lastClauseBreak = (text: string, from: number): number | null => {
  let found: number | null = null;
  for (const match of text.slice(from).matchAll(CLAUSE_BREAK)) {
    if (match.index >= LIVE_CLAUSE_MIN_CHARACTERS) {
      found = from + match.index + 1;
    }
  }
  return found;
};

const segmentUpTo = (
  text: string,
  spokenCharacters: number,
  end: number
): LiveSegment | null => {
  const segment = text.slice(spokenCharacters, end).trim();
  if (!segment) return null;
  return { text: segment, spokenCharacters: Math.min(end + 1, text.length) };
};

export const nextLiveSegment = (
  text: string,
  spokenCharacters: number,
  answerComplete: boolean,
  opener: LiveOpener = 'sentence'
): LiveSegment | null => {
  if (answerComplete) {
    return segmentUpTo(text, spokenCharacters, text.length);
  }
  const ends = sentenceEnds(text).filter(
    (end) => end - spokenCharacters >= LIVE_SEGMENT_MIN_CHARACTERS
  );
  const isOpening = spokenCharacters === 0;
  const end = !isOpening
    ? ends[ends.length - 1]
    : opener === 'sentence'
      ? ends[0]
      : earliestOpenerEnd(text, ends[0]);
  if (end !== undefined) return segmentUpTo(text, spokenCharacters, end);

  const unbroken = text.length - spokenCharacters;
  if (unbroken < LIVE_UNBROKEN_MAX_CHARACTERS) return null;
  const clause = lastClauseBreak(text, spokenCharacters);
  return clause === null ? null : segmentUpTo(text, spokenCharacters, clause);
};
