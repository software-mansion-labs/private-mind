import { decodeAudioData } from 'react-native-audio-api';
import { prepareVoiceClip } from './voiceClip';
import { VOICE_SAMPLE_RATE } from '../constants/read-aloud';

export const decodeVoiceFile = async (uri: string): Promise<Float32Array> => {
  const buffer = await decodeAudioData(uri, VOICE_SAMPLE_RATE);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) =>
    Float32Array.from(buffer.getChannelData(index))
  );
  return prepareVoiceClip({ channels, sampleRate: buffer.sampleRate });
};
