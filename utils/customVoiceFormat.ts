import type { ReverbLanguage, ReverbVoice } from 'react-native-executorch';
import { READ_ALOUD_LANGUAGES, VOICE_CODEBOOKS } from '../constants/read-aloud';

export interface CustomVoiceInfo {
  id: string;
  name: string;
  language: ReverbLanguage;
}

interface StoredCustomVoice extends CustomVoiceInfo {
  transcript: string;
  speechFrames?: number;
  codes: string[];
}

const INTEGER = /^-?\d+$/;

export const serializeCustomVoice = (
  info: CustomVoiceInfo,
  voice: ReverbVoice
): string => {
  const stored: StoredCustomVoice = {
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
    READ_ALOUD_LANGUAGES.includes(stored.language as ReverbLanguage) &&
    Array.isArray(stored.codes) &&
    stored.codes.length > 0 &&
    stored.codes.length % VOICE_CODEBOOKS === 0 &&
    stored.codes.every((code) => typeof code === 'string' && INTEGER.test(code))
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
