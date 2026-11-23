import { File } from 'expo-file-system';
import { decodeAudioData } from 'react-native-audio-api';
import { prepareVoiceClip, VoiceClipError } from './voiceClip';
import {
  VOICE_FILE_MAX_BYTES,
  VOICE_SAMPLE_RATE,
} from '../constants/read-aloud';

const BYTES_PER_MEGABYTE = 1024 * 1024;

export const VOICE_FILE_TOO_LARGE_MESSAGE = `This file is too large. Choose one under ${VOICE_FILE_MAX_BYTES / BYTES_PER_MEGABYTE} MB.`;

export const decodeVoiceFile = async (uri: string): Promise<Float32Array> => {
  if (new File(uri).size > VOICE_FILE_MAX_BYTES) {
    throw new VoiceClipError(VOICE_FILE_TOO_LARGE_MESSAGE);
  }
  const buffer = await decodeAudioData(uri, VOICE_SAMPLE_RATE);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) =>
    Float32Array.from(buffer.getChannelData(index))
  );
  return prepareVoiceClip({ channels, sampleRate: buffer.sampleRate });
};

const discardPickedFile = (uri: string) => {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch (error) {
    console.warn('Could not remove the picked audio file', error);
  }
};

export const decodePickedVoiceFile = async (
  uri: string
): Promise<Float32Array> => {
  try {
    return await decodeVoiceFile(uri);
  } finally {
    discardPickedFile(uri);
  }
};
