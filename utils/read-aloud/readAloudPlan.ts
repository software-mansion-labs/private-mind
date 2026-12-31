import type { ReverbLanguage } from 'react-native-executorch';
import {
  LANGUAGE_SAMPLE_CHARACTERS,
  MAX_STRAY_SCRIPT_SHARE,
  MIN_SPOKEN_CHARACTERS,
  READ_ALOUD_VOICES,
} from '../../constants/read-aloud';
import type { Message } from '../../database/chatRepository';
import { chosenVoiceKey, type VoiceChoices } from './readAloudVoices';
import { detectQuestionLanguage } from '../questionLanguage';
import { answerLanguageOf } from '../promptUtils';
import { cleanForSpeech } from './speechText';

export interface ReadAloudPlan {
  text: string;
  language: ReverbLanguage;
  voice: string;
}

export const isReadAloudLanguage = (code: string): code is ReverbLanguage =>
  Object.prototype.hasOwnProperty.call(READ_ALOUD_VOICES, code);

const LETTER = /\p{L}/u;
const LAST_LATIN_EXTENDED_B = 0x024f;
const LATIN_EXTENDED_ADDITIONAL_START = 0x1e00;
const LATIN_EXTENDED_ADDITIONAL_END = 0x1eff;

const isLatinLetter = (char: string): boolean => {
  const code = char.codePointAt(0) ?? 0;
  return (
    code <= LAST_LATIN_EXTENDED_B ||
    (code >= LATIN_EXTENDED_ADDITIONAL_START &&
      code <= LATIN_EXTENDED_ADDITIONAL_END)
  );
};

const isStrayScriptLetter = (char: string): boolean =>
  LETTER.test(char) && !isLatinLetter(char);

const MATH_ALPHANUMERIC = /^[\u{1D400}-\u{1D7FF}]+$/u;
const GREEK = /^[\u0370-\u03FF\u1F00-\u1FFF]+$/u;
const MAX_GREEK_SYMBOL_LETTERS = 2;
const EMPTY_BRACKETS = /\(\s*\)|\[\s*\]|\{\s*\}|«\s*»|“\s*”|"\s*"/g;
const SPACE_BEFORE_PUNCTUATION = /\s+([.,;:!?])/g;

const isSymbolRun = (run: string): boolean =>
  MATH_ALPHANUMERIC.test(run) ||
  (GREEK.test(run) && [...run].length <= MAX_GREEK_SYMBOL_LETTERS);

const withoutEmptyBrackets = (text: string): string => {
  let previous: string;
  let current = text;
  do {
    previous = current;
    current = current.replace(EMPTY_BRACKETS, '');
  } while (current !== previous);
  return current;
};

const tidied = (text: string): string =>
  withoutEmptyBrackets(text)
    .replace(/\s+/g, ' ')
    .replace(SPACE_BEFORE_PUNCTUATION, '$1')
    .trim();

interface ScriptPiece {
  text: string;
  stray: boolean;
}

const scriptPieces = (text: string): ScriptPiece[] => {
  const pieces: ScriptPiece[] = [];
  for (const char of text) {
    const stray = isStrayScriptLetter(char);
    const last = pieces[pieces.length - 1];
    if (stray && last?.stray) {
      last.text += char;
      continue;
    }
    pieces.push({ text: char, stray });
  }
  return pieces;
};

const withoutStrayScripts = (text: string): string | null => {
  let letters = 0;
  let stray = 0;
  let kept = '';
  for (const piece of scriptPieces(text)) {
    if (!piece.stray) {
      if (LETTER.test(piece.text)) letters += 1;
      kept += piece.text;
      continue;
    }
    if (isSymbolRun(piece.text)) continue;
    const length = [...piece.text].length;
    letters += length;
    stray += length;
  }
  if (stray > letters * MAX_STRAY_SCRIPT_SHARE) return null;
  return tidied(kept);
};

const spokenLanguageOf = (text: string): ReverbLanguage | null => {
  const detected = detectQuestionLanguage(
    text.slice(0, LANGUAGE_SAMPLE_CHARACTERS)
  );
  return detected && isReadAloudLanguage(detected.code) ? detected.code : null;
};

export const readAloudPlanFor = (
  message: Pick<Message, 'role' | 'content'>,
  voiceChoices: VoiceChoices = {},
  expectedLanguage: ReverbLanguage | null = null
): ReadAloudPlan | null => {
  if (message.role !== 'assistant') return null;

  const text = withoutStrayScripts(cleanForSpeech(message.content));
  if (text === null || text.length < MIN_SPOKEN_CHARACTERS) return null;

  const language = expectedLanguage ?? spokenLanguageOf(text);
  if (!language) return null;

  return {
    text,
    language,
    voice: chosenVoiceKey(language, voiceChoices),
  };
};

export const expectedAnswerLanguageOf = (
  chatMessages: Message[]
): ReverbLanguage | null => {
  const expected = answerLanguageOf(chatMessages)?.code;
  return expected && isReadAloudLanguage(expected) ? expected : null;
};
