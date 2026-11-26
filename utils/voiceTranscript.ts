import type { ReverbLanguage, WhisperLanguage } from 'react-native-executorch';
import { hasRepetitionLoop } from './loopDetection';
import { withoutNonSpeechNotes } from './whisperTranscript';
import {
  MIN_HEARD_LETTERS_PER_SECOND,
  TRANSCRIPT_MAX_MISSING_OR_EXTRA_WORDS,
  TRANSCRIPT_MAX_WORD_ERROR_RATE,
  TRANSCRIPT_WORD_SLIP_SHARE,
  VOICE_TRANSCRIPTION_LANGUAGES,
} from '../constants/read-aloud';

const COMBINING_MARK = /\p{M}/gu;
const NOT_LETTER_OR_DIGIT = /[^\p{L}\p{N}]+/gu;
const LETTER = /\p{L}/gu;

export const whisperLanguageFor = (
  language: ReverbLanguage
): WhisperLanguage | null => VOICE_TRANSCRIPTION_LANGUAGES[language] ?? null;

export const comparableWords = (text: string): string[] =>
  text
    .normalize('NFKD')
    .replace(COMBINING_MARK, '')
    .toLowerCase()
    .replace(NOT_LETTER_OR_DIGIT, ' ')
    .split(' ')
    .filter(Boolean);

export type ReadingVerdict = 'matches' | 'stops-early' | 'differs';

const letterDistance = (a: string, b: string): number => {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row.push(
        Math.min(
          previous[j]! + 1,
          row[j - 1]! + 1,
          previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
        )
      );
    }
    previous = row;
  }
  return previous[b.length]!;
};

const isSameWord = (expected: string, heard: string): boolean =>
  expected === heard ||
  letterDistance(expected, heard) <=
    Math.max(1, Math.floor(expected.length * TRANSCRIPT_WORD_SLIP_SHARE));

interface WordErrors {
  edits: number;
  missingOrExtra: number;
}

const fewerErrors = (a: WordErrors, b: WordErrors): WordErrors => {
  if (a.edits !== b.edits) return a.edits < b.edits ? a : b;
  return a.missingOrExtra <= b.missingOrExtra ? a : b;
};

const withMissingOrExtraWord = ({
  edits,
  missingOrExtra,
}: WordErrors): WordErrors => ({
  edits: edits + 1,
  missingOrExtra: missingOrExtra + 1,
});

const onlyMissingOrExtra = (count: number): WordErrors => ({
  edits: count,
  missingOrExtra: count,
});

const wordErrors = (expected: string[], actual: string[]): WordErrors => {
  let previous = Array.from({ length: actual.length + 1 }, (_, j) =>
    onlyMissingOrExtra(j)
  );
  for (let i = 1; i <= expected.length; i += 1) {
    const row = [onlyMissingOrExtra(i)];
    for (let j = 1; j <= actual.length; j += 1) {
      const diagonal = previous[j - 1]!;
      const substitution = isSameWord(expected[i - 1]!, actual[j - 1]!)
        ? diagonal
        : { ...diagonal, edits: diagonal.edits + 1 };
      const skip = fewerErrors(
        withMissingOrExtraWord(previous[j]!),
        withMissingOrExtraWord(row[j - 1]!)
      );
      row.push(fewerErrors(substitution, skip));
    }
    previous = row;
  }
  return previous[actual.length]!;
};

const withinTolerance = (expected: string[], actual: string[]): boolean => {
  if (expected.length === 0) return actual.length === 0;
  const { edits, missingOrExtra } = wordErrors(expected, actual);
  return (
    edits / expected.length <= TRANSCRIPT_MAX_WORD_ERROR_RATE &&
    missingOrExtra <= TRANSCRIPT_MAX_MISSING_OR_EXTRA_WORDS
  );
};

const isCutShort = (expected: string, heard: string): boolean =>
  heard !== expected && expected.length > heard.length;

const startsAsWritten = (expected: string[], actual: string[]): boolean => {
  const [first, heard] = [expected[0], actual[0]];
  if (first === undefined || heard === undefined) return false;
  return (
    isSameWord(first, heard) &&
    !(isCutShort(first, heard) && first.endsWith(heard))
  );
};

const endsAsWritten = (expected: string[], actual: string[]): boolean => {
  const [last, heard] = [expected.at(-1), actual.at(-1)];
  if (last === undefined || heard === undefined) return false;
  return (
    isSameWord(last, heard) &&
    !(isCutShort(last, heard) && last.startsWith(heard))
  );
};

export const readingVerdict = (
  sentence: string,
  heard: string
): ReadingVerdict => {
  const expected = comparableWords(sentence);
  const actual = comparableWords(heard);
  if (!startsAsWritten(expected, actual)) return 'differs';
  if (endsAsWritten(expected, actual) && withinTolerance(expected, actual)) {
    return 'matches';
  }
  const readSoFar = expected.slice(0, actual.length);
  const stoppedEarly =
    actual.length < expected.length && withinTolerance(readSoFar, actual);
  return stoppedEarly ? 'stops-early' : 'differs';
};

export const readsAsWritten = (sentence: string, heard: string): boolean =>
  readingVerdict(sentence, heard) === 'matches';

export const transcribesConsistently = (
  whole: string,
  parts: string[]
): boolean =>
  withinTolerance(
    comparableWords(whole),
    comparableWords(parts.map(withoutNonSpeechNotes).join(' '))
  );

const letterCount = (text: string): number => text.match(LETTER)?.length ?? 0;

export const heardReading = (raw: string): string | null => {
  const text = withoutNonSpeechNotes(raw);
  if (letterCount(text) === 0 || hasRepetitionLoop(text)) return null;
  return text;
};

export const heardSpeech = (raw: string, seconds: number): string | null => {
  const text = withoutNonSpeechNotes(raw);
  if (letterCount(text) < seconds * MIN_HEARD_LETTERS_PER_SECOND) return null;
  if (hasRepetitionLoop(text)) return null;
  return text;
};
