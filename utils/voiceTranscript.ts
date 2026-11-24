import type { ReverbLanguage, WhisperLanguage } from 'react-native-executorch';
import { hasRepetitionLoop } from './loopDetection';
import { withoutNonSpeechNotes } from './whisperTranscript';
import {
  MIN_HEARD_LETTERS_PER_SECOND,
  SENTENCE_MATCH_MAX_WORD_ERROR_RATE,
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

const editDistance = (from: string[], to: string[]): number => {
  let previous = Array.from({ length: to.length + 1 }, (_, i) => i);
  for (let i = 1; i <= from.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= to.length; j += 1) {
      const substitution =
        previous[j - 1]! + (from[i - 1] === to[j - 1] ? 0 : 1);
      row.push(Math.min(previous[j]! + 1, row[j - 1]! + 1, substitution));
    }
    previous = row;
  }
  return previous[to.length]!;
};

export const wordErrorRate = (reference: string, heard: string): number => {
  const expected = comparableWords(reference);
  const actual = comparableWords(heard);
  if (expected.length === 0) return actual.length === 0 ? 0 : 1;
  return editDistance(expected, actual) / expected.length;
};

export const recordingTranscript = (
  sentence: string,
  heard: string | null
): string => {
  if (heard === null) return sentence;
  const readAsWritten =
    wordErrorRate(sentence, heard) <= SENTENCE_MATCH_MAX_WORD_ERROR_RATE;
  return readAsWritten ? sentence : heard;
};

const letterCount = (text: string): number => text.match(LETTER)?.length ?? 0;

export const heardSpeech = (raw: string, seconds: number): string | null => {
  const text = withoutNonSpeechNotes(raw);
  if (letterCount(text) < seconds * MIN_HEARD_LETTERS_PER_SECOND) return null;
  if (hasRepetitionLoop(text)) return null;
  return text;
};
