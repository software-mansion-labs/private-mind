import type { ReverbLanguage, ReverbVoice } from 'react-native-executorch';
import {
  CUSTOM_VOICE_FORMAT_VERSION,
  CUSTOM_VOICE_TRANSCRIPT_MAX_LENGTH,
  READ_ALOUD_LANGUAGES,
  VOICE_CODE_LIMIT,
  VOICE_CODEBOOKS,
} from '../constants/read-aloud';

export interface CustomVoiceInfo {
  id: string;
  name: string;
  language: ReverbLanguage;
}

interface StoredCustomVoice extends CustomVoiceInfo {
  version?: number;
  transcript: string;
  speechFrames?: number;
  codes: string[];
}

const INTEGER = /^-?\d+$/;

export const CUSTOM_VOICE_TRANSCRIPT_EMPTY_MESSAGE =
  'Type what is said in the audio.';
export const CUSTOM_VOICE_TRANSCRIPT_TOO_LONG_MESSAGE = `The text is too long. Keep it under ${CUSTOM_VOICE_TRANSCRIPT_MAX_LENGTH} characters, matching the first seconds of the audio.`;

export const customVoiceTranscriptIssue = (
  transcript: string
): string | null => {
  const trimmed = transcript.trim();
  if (!trimmed) return CUSTOM_VOICE_TRANSCRIPT_EMPTY_MESSAGE;
  if (trimmed.length > CUSTOM_VOICE_TRANSCRIPT_MAX_LENGTH) {
    return CUSTOM_VOICE_TRANSCRIPT_TOO_LONG_MESSAGE;
  }
  return null;
};

const isCodeInRange = (code: string) => {
  if (!INTEGER.test(code)) return false;
  const value = BigInt(code);
  return value >= 0n && value < VOICE_CODE_LIMIT;
};

const isKnownVersion = (version: unknown) =>
  version === undefined ||
  (Number.isInteger(version) &&
    (version as number) >= 1 &&
    (version as number) <= CUSTOM_VOICE_FORMAT_VERSION);

const isPositiveInteger = (value: unknown) =>
  value === undefined || (Number.isInteger(value) && (value as number) > 0);

export const serializeCustomVoice = (
  info: CustomVoiceInfo,
  voice: ReverbVoice
): string => {
  const stored: StoredCustomVoice = {
    version: CUSTOM_VOICE_FORMAT_VERSION,
    id: info.id,
    name: info.name,
    language: voice.language,
    transcript: voice.transcript,
    speechFrames: voice.speechFrames,
    codes: Array.from(voice.codes, (code) => code.toString()),
  };
  return JSON.stringify(stored);
};

const isStoredCustomVoice = (value: unknown): value is StoredCustomVoice => {
  if (typeof value !== 'object' || value === null) return false;
  const stored = value as Partial<StoredCustomVoice>;
  return (
    typeof stored.id === 'string' &&
    typeof stored.name === 'string' &&
    typeof stored.transcript === 'string' &&
    isKnownVersion(stored.version) &&
    isPositiveInteger(stored.speechFrames) &&
    READ_ALOUD_LANGUAGES.includes(stored.language as ReverbLanguage) &&
    Array.isArray(stored.codes) &&
    stored.codes.length > 0 &&
    stored.codes.length % VOICE_CODEBOOKS === 0 &&
    stored.codes.every(
      (code) => typeof code === 'string' && isCodeInRange(code)
    )
  );
};

export const parseCustomVoice = (
  json: string
): { info: CustomVoiceInfo; voice: ReverbVoice } => {
  const stored: unknown = JSON.parse(json);
  if (!isStoredCustomVoice(stored)) {
    throw new Error('The saved voice is damaged.');
  }
  return {
    info: { id: stored.id, name: stored.name, language: stored.language },
    voice: {
      codes: BigInt64Array.from(stored.codes, (code) => BigInt(code)),
      transcript: stored.transcript,
      language: stored.language,
      speechFrames: stored.speechFrames,
    },
  };
};
