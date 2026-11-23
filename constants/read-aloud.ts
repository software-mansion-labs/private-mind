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

export const READ_ALOUD_LANGUAGES: ReverbLanguage[] = [
  'de',
  'en',
  'es',
  'fr',
  'it',
  'pl',
  'pt',
];

export const READ_ALOUD_LANGUAGE_NAMES: Record<ReverbLanguage, string> = {
  de: 'German',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian',
  pl: 'Polish',
  pt: 'Portuguese',
};

export const READ_ALOUD_PREVIEW_SENTENCES: Record<ReverbLanguage, string> = {
  de: 'Hallo, so klingt diese Stimme, wenn sie Ihnen eine Antwort vorliest.',
  en: 'Hello, this is how this voice sounds when it reads an answer to you.',
  es: 'Hola, así suena esta voz cuando te lee una respuesta en voz alta.',
  fr: 'Bonjour, voici comment cette voix sonne quand elle vous lit une réponse.',
  it: 'Ciao, ecco come suona questa voce quando ti legge una risposta.',
  pl: 'Cześć, tak brzmi ten głos, kiedy czyta Ci odpowiedź na głos.',
  pt: 'Olá, é assim que esta voz soa quando lê uma resposta para você.',
};

export const CUSTOM_VOICE_KEY_PREFIX = 'custom:';
export const PREVIEW_MESSAGE_ID = -1;
export const READ_ALOUD_BUSY_MESSAGE =
  'Wait until the model has finished, then try again.';
