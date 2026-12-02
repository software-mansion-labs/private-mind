import type { ReverbLanguage, WhisperLanguage } from 'react-native-executorch';
import { hasRepetitionLoop } from '../../loopDetection';
import { withoutNonSpeechNotes } from '../../whisperTranscript';
import { VOICE_TRANSCRIPTION_LANGUAGES } from '../../../constants/read-aloud';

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

const letterCount = (text: string): number => text.match(LETTER)?.length ?? 0;

export const heardReading = (raw: string): string | null => {
  const text = withoutNonSpeechNotes(raw);
  if (letterCount(text) === 0 || hasRepetitionLoop(text)) return null;
  return text;
};
