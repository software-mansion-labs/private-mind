import type {
  ReverbDefaultVoiceName,
  ReverbLanguage,
} from 'react-native-executorch';

export const READ_ALOUD_VOICES: Record<ReverbLanguage, ReverbDefaultVoiceName> =
  {
    de: 'de_female_standard',
    en: 'en_female_narrator',
    es: 'es_male_standard_1',
    fr: 'fr_female_standard',
    it: 'it_male_standard',
    pl: 'pl_male_standard',
    pt: 'pt_female_standard',
  };

export const MAX_SPOKEN_CHARACTERS = 3000;
export const LANGUAGE_SAMPLE_CHARACTERS = 600;
export const MAX_STRAY_SCRIPT_SHARE = 0.1;
export const MIN_SPOKEN_CHARACTERS = 2;
export const PLAYBACK_START_TIMEOUT_MS = 30_000;
export const READ_ALOUD_MODEL_FILES_LABEL = 'Read aloud';
export const READ_ALOUD_PROGRESS_INTERVAL_MS = 250;

export const READ_ALOUD_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
export const DEFAULT_READ_ALOUD_SPEED = 1;

export const READ_ALOUD_QUALITY_STEPS = {
  fast: 4,
  balanced: 6,
  best: 8,
} as const;

export type ReadAloudQuality = keyof typeof READ_ALOUD_QUALITY_STEPS;
export const DEFAULT_READ_ALOUD_QUALITY: ReadAloudQuality = 'balanced';

export const isReadAloudSpeed = (value: unknown): value is number =>
  READ_ALOUD_SPEEDS.some((speed) => speed === value);

export const isReadAloudQuality = (value: unknown): value is ReadAloudQuality =>
  typeof value === 'string' &&
  Object.prototype.hasOwnProperty.call(READ_ALOUD_QUALITY_STEPS, value);
