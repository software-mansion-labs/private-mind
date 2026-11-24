import type { ReverbLanguage, WhisperLanguage } from 'react-native-executorch';
import { hasRepetitionLoop } from './loopDetection';
import { withoutNonSpeechNotes } from './whisperTranscript';
import {
  MIN_HEARD_LETTERS_PER_SECOND,
  SENTENCE_EDGE_WORDS,
  TRANSCRIPT_MAX_MISSING_OR_EXTRA_WORDS,
  TRANSCRIPT_MAX_WORD_ERROR_RATE,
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
      const substitution =
        expected[i - 1] === actual[j - 1]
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

const sameWords = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((word, i) => word === b[i]);

const keepsSentenceEdges = (expected: string[], actual: string[]): boolean =>
  sameWords(
    actual.slice(0, SENTENCE_EDGE_WORDS),
    expected.slice(0, SENTENCE_EDGE_WORDS)
  ) &&
  sameWords(
    actual.slice(-SENTENCE_EDGE_WORDS),
    expected.slice(-SENTENCE_EDGE_WORDS)
  );

export const readsAsWritten = (sentence: string, heard: string): boolean => {
  const expected = comparableWords(sentence);
  const actual = comparableWords(heard);
  return (
    keepsSentenceEdges(expected, actual) && withinTolerance(expected, actual)
  );
};

export const transcribesConsistently = (
  whole: string,
  parts: string[]
): boolean =>
  withinTolerance(
    comparableWords(whole),
    comparableWords(parts.map(withoutNonSpeechNotes).join(' '))
  );

const letterCount = (text: string): number => text.match(LETTER)?.length ?? 0;

export const heardSpeech = (raw: string, seconds: number): string | null => {
  const text = withoutNonSpeechNotes(raw);
  if (letterCount(text) < seconds * MIN_HEARD_LETTERS_PER_SECOND) return null;
  if (hasRepetitionLoop(text)) return null;
  return text;
};
