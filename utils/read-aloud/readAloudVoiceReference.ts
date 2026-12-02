import { File } from 'expo-file-system';
import type {
  ReverbDefaultVoiceName,
  ReverbTtsModel,
  ReverbVoice,
} from 'react-native-executorch';
import { REVERB_VOICE_CODEBOOKS } from '../../constants/read-aloud';
import type { VoiceReference } from './estimateSpeechSeconds';

const FILE_SCHEME = 'file://';

const isCustomVoice = (
  speaker: ReverbDefaultVoiceName | ReverbVoice
): speaker is ReverbVoice => typeof speaker === 'object';

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

export const voiceReferenceOf = (voice: ReverbVoice): VoiceReference => ({
  transcript: voice.transcript,
  frames: voice.codes.length / REVERB_VOICE_CODEBOOKS,
  speechFrames: voice.speechFrames,
});

export const parseVoiceReference = (json: string): VoiceReference | null => {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { codes, transcript, speech_frames } = parsed as {
    codes?: unknown;
    transcript?: unknown;
    speech_frames?: unknown;
  };
  if (!Array.isArray(codes) || typeof transcript !== 'string') return null;
  const frames = codes.length / REVERB_VOICE_CODEBOOKS;
  if (!isPositiveInteger(frames)) return null;
  return {
    transcript,
    frames,
    speechFrames: isPositiveInteger(speech_frames) ? speech_frames : undefined,
  };
};

export const loadVoiceReference = async (
  files: ReverbTtsModel<ReverbDefaultVoiceName>,
  speaker: ReverbDefaultVoiceName | ReverbVoice
): Promise<VoiceReference | null> => {
  if (isCustomVoice(speaker)) return voiceReferenceOf(speaker);
  const path = files.voices?.[speaker];
  if (!path) return null;
  try {
    return parseVoiceReference(await new File(`${FILE_SCHEME}${path}`).text());
  } catch (error) {
    console.warn('Could not read the voice reference', error);
    return null;
  }
};
