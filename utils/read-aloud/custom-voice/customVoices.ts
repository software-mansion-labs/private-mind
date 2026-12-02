import { Directory, File, Paths } from 'expo-file-system';
import type { ReverbVoice } from 'react-native-executorch';
import { CUSTOM_VOICE_DIRECTORY } from '../../../constants/read-aloud';
import { CUSTOM_VOICE_MISSING_MESSAGE } from '../../../constants/copy/custom-voice';
import {
  parseCustomVoice,
  serializeCustomVoice,
  type CustomVoiceInfo,
} from './customVoiceFormat';

const JSON_EXTENSION = '.json';
const VOICE_ID_RADIX = 36;
const VOICE_ID_RANDOM_LENGTH = 6;

const idOfFile = (file: File): string => {
  const name = file.uri.split('/').pop() ?? '';
  return decodeURIComponent(name.slice(0, -JSON_EXTENSION.length));
};

const isVoiceFile = (entry: Directory | File): entry is File =>
  'text' in entry && entry.uri.endsWith(JSON_EXTENSION);

const directory = () => new Directory(Paths.document, CUSTOM_VOICE_DIRECTORY);

const fileOf = (id: string) =>
  new File(
    Paths.document,
    CUSTOM_VOICE_DIRECTORY,
    `${encodeURIComponent(id)}${JSON_EXTENSION}`
  );

export const newCustomVoiceId = (): string =>
  `${Date.now().toString(VOICE_ID_RADIX)}${Math.random()
    .toString(VOICE_ID_RADIX)
    .slice(2, 2 + VOICE_ID_RANDOM_LENGTH)}`;

export const saveCustomVoice = async (
  info: CustomVoiceInfo,
  voice: ReverbVoice
): Promise<void> => {
  directory().create({ idempotent: true, intermediates: true });
  await fileOf(info.id).write(serializeCustomVoice(info, voice));
};

export const loadCustomVoice = async (id: string): Promise<ReverbVoice> => {
  const file = fileOf(id);
  if (!file.exists) throw new Error(CUSTOM_VOICE_MISSING_MESSAGE);
  return parseCustomVoice(await file.text()).voice;
};

export const listCustomVoices = async (): Promise<CustomVoiceInfo[]> => {
  const folder = directory();
  if (!folder.exists) return [];
  const files = folder.list().filter(isVoiceFile);
  const voices: CustomVoiceInfo[] = [];
  for (const file of files) {
    try {
      const { info } = parseCustomVoice(await file.text());
      voices.push({ ...info, id: idOfFile(file) });
    } catch (error) {
      console.warn('Skipping an unreadable saved voice', error);
    }
  }
  return voices.sort((a, b) => a.name.localeCompare(b.name));
};

export const deleteCustomVoice = (id: string): void => {
  const file = fileOf(id);
  if (file.exists) file.delete();
};
