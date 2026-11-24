import { SWM_AI_LABS_NAME } from './model-attribution';
import type {
  ReverbDefaultVoiceName,
  ReverbLanguage,
  WhisperLanguage,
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
export const READ_ALOUD_MODEL_FILES_LABEL = 'Voice';
export const READ_ALOUD_MODEL_NAME = 'Reverb TTS';
export const READ_ALOUD_MODEL_PROVIDER = SWM_AI_LABS_NAME;
export const READ_ALOUD_MODEL_DESCRIPTION =
  'Runs on this phone. Nothing you listen to leaves the device.';
export const READ_ALOUD_PROGRESS_INTERVAL_MS = 250;
export const OPENER_MAX_CHARACTERS = 90;
export const OPENER_MIN_CLAUSE_CHARACTERS = 30;

export const READ_ALOUD_SPEEDS = [0.75, 1, 1.25, 1.5] as const;
export const DEFAULT_READ_ALOUD_SPEED = 1;

export const READ_ALOUD_QUALITY_STEPS = {
  fast: 4,
  balanced: 6,
  best: 8,
} as const;

export const READ_ALOUD_ENGINES = ['auto', 'gpu', 'cpu'] as const;
export type ReadAloudEngine = (typeof READ_ALOUD_ENGINES)[number];
export const DEFAULT_READ_ALOUD_ENGINE: ReadAloudEngine = 'auto';
export const isReadAloudEngine = (value: unknown): value is ReadAloudEngine =>
  READ_ALOUD_ENGINES.includes(value as ReadAloudEngine);

export type ReadAloudQuality = keyof typeof READ_ALOUD_QUALITY_STEPS;
export type ReadAloudQualityChoice = ReadAloudQuality | 'auto';
export const DEFAULT_READ_ALOUD_QUALITY: ReadAloudQualityChoice = 'auto';
export type ReadAloudBackend = 'gpu' | 'cpu';
export const READ_ALOUD_ENGINE_TRIAL_MESSAGE =
  'Trying a different speech engine to make listening faster.';

export const isReadAloudSpeed = (value: unknown): value is number =>
  READ_ALOUD_SPEEDS.some((speed) => speed === value);

export const nearestReadAloudSpeed = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_READ_ALOUD_SPEED;
  }
  return READ_ALOUD_SPEEDS.reduce((nearest, speed) =>
    Math.abs(speed - value) < Math.abs(nearest - value) ? speed : nearest
  );
};

export const isReadAloudQuality = (value: unknown): value is ReadAloudQuality =>
  typeof value === 'string' &&
  Object.prototype.hasOwnProperty.call(READ_ALOUD_QUALITY_STEPS, value);

export const isReadAloudQualityChoice = (
  value: unknown
): value is ReadAloudQualityChoice =>
  value === 'auto' || isReadAloudQuality(value);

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

export const READ_ALOUD_LANGUAGE_NATIVE_NAMES: Record<ReverbLanguage, string> =
  {
    de: 'Deutsch',
    en: 'English',
    es: 'Español',
    fr: 'Français',
    it: 'Italiano',
    pl: 'Polski',
    pt: 'Português',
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
export const READ_ALOUD_PREVIEW_SLOT = -1;
export const READ_ALOUD_DICTATING_MESSAGE =
  'Finish dictating before listening.';
export const READ_ALOUD_BUSY_MESSAGE =
  'Wait until the model has finished, then try again.';

export const VOICE_SAMPLE_RATE = 24_000;
export const MIN_VOICE_CLIP_SECONDS = 1;
export const MAX_VOICE_CLIP_SECONDS = 20;
export const VOICE_CODEBOOKS = 8;
export const CUSTOM_VOICE_DIRECTORY = 'read-aloud-voices';
export const CUSTOM_VOICE_NAME_MAX_LENGTH = 40;
export const VOICE_RECORDING_BUFFER_SAMPLES = 2_400;
export const VOICE_CODEC_ENCODER_BYTES = 90_000_000;
export const VOICE_FILE_TYPES = ['audio/*'];

export const CUSTOM_VOICE_SENTENCES: Record<ReverbLanguage, string> = {
  de: 'Jeden Morgen öffne ich das Fenster und höre den Vögeln draußen zu. Dann koche ich mir einen heißen Kaffee und setze mich an den Küchentisch. Das ist die ruhigste Zeit meines Tages.',
  en: 'Every morning I open the window and listen to the birds outside. Then I make a hot cup of coffee and sit at the kitchen table. It is the calmest part of my day.',
  es: 'Cada mañana abro la ventana y escucho cantar a los pájaros. Después preparo un café con leche y me siento a la mesa de la cocina. Es el momento más tranquilo de mi día.',
  fr: "Chaque matin, j'ouvre la fenêtre et j'écoute chanter les oiseaux. Ensuite, je prépare un café chaud et je m'assois à la table de la cuisine. C'est le moment le plus calme de ma journée.",
  it: 'Ogni mattina apro la finestra e ascolto gli uccelli che cantano fuori. Poi preparo un caffè caldo e mi siedo al tavolo della cucina. Sono i minuti più tranquilli della mia giornata.',
  pl: 'Każdego ranka otwieram okno i słucham, jak na drzewach śpiewają ptaki. Potem robię sobie gorącą kawę i siadam przy kuchennym stole. To najspokojniejsza pora mojego dnia.',
  pt: 'Todas as manhãs abro a janela e ouço os pássaros lá fora. Depois preparo um café quente e me sento à mesa da cozinha. Gosto muito deste momento tranquilo do meu dia.',
};

export const VOICE_TRANSCRIPTION_LANGUAGES: Partial<
  Record<ReverbLanguage, WhisperLanguage>
> = {
  de: 'de',
  en: 'en',
  es: 'es',
  fr: 'fr',
  it: 'it',
  pl: 'pl',
  pt: 'pt',
};
export const TRANSCRIPT_MAX_WORD_ERROR_RATE = 0.07;
export const TRANSCRIPT_MAX_MISSING_OR_EXTRA_WORDS = 0;
export const SENTENCE_EDGE_WORDS = 2;
export const MIN_HEARD_LETTERS_PER_SECOND = 3;
export const VOICE_CLIP_CUT_GAP_SECONDS = 0.25;
export const VOICE_CLIP_FRAME_SECONDS = 0.02;
export const VOICE_CLIP_PADDING_SECONDS = 0.15;
export const VOICE_CLIP_SPEECH_SHARE_OF_PEAK = 0.1;
export const VOICE_CLIP_MIN_SPEECH_FRAMES = 3;

export const STREAMING_MAX_REAL_TIME_FACTOR = 0.8;
export const READ_ALOUD_MAX_REAL_TIME_FACTOR = 1.5;
export const SPEED_PREVIOUS_READING_WEIGHT = 0.5;
export const GOOD_TO_SLOW_ABOVE_FACTOR = 0.9;
export const SLOW_TO_GOOD_BELOW_FACTOR = 0.7;
export const SLOW_TO_TOO_SLOW_ABOVE_FACTOR = 1.65;
export const TOO_SLOW_TO_SLOW_BELOW_FACTOR = 1.35;
export const READ_ALOUD_SLOW_NOTICE_MESSAGE =
  'Listening starts after a short wait on this phone.';
export const READ_ALOUD_TOO_SLOW_NOTICE_MESSAGE =
  'Listening is too slow on this phone, so it has been turned off. You can turn it back on in Settings.';

const BYTES_PER_GB = 1024 * 1024 * 1024;
export const READ_ALOUD_MIN_RAM_BYTES_IOS = 6 * BYTES_PER_GB;
export const READ_ALOUD_MIN_RAM_BYTES_ANDROID = 6 * BYTES_PER_GB;

export const READ_ALOUD_CACHE_MAX_SECONDS = 400;
export const READ_ALOUD_PLAYBACK_POLL_MS = 250;

export const REVERB_ENDCUT_SECONDS = 0.2;
export const REVERB_MIN_CHUNK_FRAMES = 10;
export const REVERB_MAX_CHUNK_SECONDS = 20;
export const REVERB_VOICE_CODEBOOKS = 8;
export const REVERB_PAUSE_SECONDS: Record<string, number> = {
  '.': 0.375,
  '?': 0.5,
  '!': 0.25,
  ';': 0.4,
  '...': 1,
  ',': 0.13,
  ':': 0.25,
  '-': 0.2,
};
export const PLAYBACK_FRACTION_CAP_BEFORE_END = 0.98;
export const READ_ALOUD_WIND_DOWN_TIMEOUT_MS = 5_000;
export const AUDIO_INTERRUPTION_BEGAN = 'began';
export const AUDIO_ROUTE_LOST_REASON = 'OldDeviceUnavailable';
export const OPENER_MAX_REAL_TIME_FACTOR = 1;
export const MIN_CHUNKS_TO_RECORD_SPEED = 2;
export const PLAYBACK_START_SAFETY_MARGIN = 1.15;
export const PROGRESS_CAP_BEFORE_START = 0.99;

export const CUSTOM_VOICE_FORMAT_VERSION = 1;
export const VOICE_CODE_LIMIT = 1024;
export const VOICE_CLIP_MIN_RMS = 0.005;
export const VOICE_FILE_MAX_BYTES = 30 * 1024 * 1024;
export const CUSTOM_VOICE_TRANSCRIPT_MAX_LENGTH = 500;
export const OPENER_MIN_CHARACTERS = 20;
export const SENTENCE_LOOKAHEAD_CHARACTERS = 8;
