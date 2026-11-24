import {
  models,
  type ReverbDefaultVoiceName,
  type ReverbLanguage,
} from 'react-native-executorch';
import {
  CUSTOM_VOICE_KEY_PREFIX,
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

const VOICE_STYLE_NAMES: Record<string, string> = {
  standard: '',
  narrator: 'Narrator',
  whisper: 'Whisper',
  angry: 'Intense',
  expressive: 'Expressive',
};

export const presetVoiceLabel = (name: string): string => {
  const [gender = '', style = '', number] = name
    .slice(LANGUAGE_PREFIX_LENGTH)
    .split('_');
  const styleName = VOICE_STYLE_NAMES[style] ?? capitalized(style);
  const label = [capitalized(gender), styleName].filter(Boolean).join(' · ');
  return number ? `${label} ${number}` : label;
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

export const readAloudLanguageLabel = (language: ReverbLanguage): string => {
  const english = READ_ALOUD_LANGUAGE_NAMES[language];
  const native = READ_ALOUD_LANGUAGE_NATIVE_NAMES[language];
  return english === native ? english : `${english} · ${native}`;
};
