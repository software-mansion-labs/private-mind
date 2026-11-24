import {
  models,
  type ReverbDefaultVoiceName,
  type ReverbLanguage,
} from 'react-native-executorch';
import {
  CUSTOM_VOICE_KEY_PREFIX,
  READ_ALOUD_LANGUAGES,
  READ_ALOUD_LANGUAGE_NAMES,
  READ_ALOUD_LANGUAGE_NATIVE_NAMES,
  READ_ALOUD_PREVIEW_SENTENCES,
  READ_ALOUD_VOICES,
} from '../constants/read-aloud';

export type VoiceChoices = Partial<Record<ReverbLanguage, string>>;

const LANGUAGE_PREFIX_LENGTH = 3;

const presetNames = (): ReverbDefaultVoiceName[] =>
  Object.keys(
    models.textToSpeech.REVERB.DEFAULT.voices ?? {}
  ) as ReverbDefaultVoiceName[];

export const presetVoicesFor = (
  language: ReverbLanguage
): ReverbDefaultVoiceName[] =>
  presetNames().filter((name) => name.startsWith(`${language}_`));

export const isPresetVoice = (key: string): key is ReverbDefaultVoiceName =>
  presetNames().some((name) => name === key);

export const customVoiceKey = (id: string): string =>
  `${CUSTOM_VOICE_KEY_PREFIX}${id}`;

export const isCustomVoiceKey = (key: string): boolean =>
  key.startsWith(CUSTOM_VOICE_KEY_PREFIX);

export const customVoiceId = (key: string): string =>
  key.slice(CUSTOM_VOICE_KEY_PREFIX.length);

const capitalized = (word: string): string =>
  word.charAt(0).toUpperCase() + word.slice(1);

export const presetVoiceLabel = (name: string): string => {
  const [gender = '', ...style] = name.slice(LANGUAGE_PREFIX_LENGTH).split('_');
  return `${capitalized(gender)} · ${style.join(' ')}`;
};

export const chosenVoiceKey = (
  language: ReverbLanguage,
  choices: VoiceChoices
): string => {
  const choice = choices[language];
  if (!choice) return READ_ALOUD_VOICES[language];
  if (isCustomVoiceKey(choice)) return choice;
  const isPresetOfLanguage =
    isPresetVoice(choice) && choice.startsWith(`${language}_`);
  return isPresetOfLanguage ? choice : READ_ALOUD_VOICES[language];
};

export const previewPlanFor = (language: ReverbLanguage, voice: string) => ({
  text: READ_ALOUD_PREVIEW_SENTENCES[language],
  language,
  voice,
});

const withoutDiacritics = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export const readAloudLanguagesMatching = (query: string): ReverbLanguage[] => {
  const needle = withoutDiacritics(query);
  if (!needle) return [...READ_ALOUD_LANGUAGES];
  return READ_ALOUD_LANGUAGES.filter((language) =>
    [
      language,
      READ_ALOUD_LANGUAGE_NAMES[language],
      READ_ALOUD_LANGUAGE_NATIVE_NAMES[language],
    ].some((name) => withoutDiacritics(name).includes(needle))
  );
};

export const readAloudLanguageLabel = (language: ReverbLanguage): string => {
  const english = READ_ALOUD_LANGUAGE_NAMES[language];
  const native = READ_ALOUD_LANGUAGE_NATIVE_NAMES[language];
  return english === native ? english : `${english} · ${native}`;
};
