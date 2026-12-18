import { AudioManager, AudioRecorder } from 'react-native-audio-api';
import { LIVE_SAMPLE_RATE_HZ } from './utteranceBuffer';

export const LIVE_CHUNK_SECONDS = 0.15;
export const LIVE_CHUNK_SAMPLES = Math.floor(
  LIVE_SAMPLE_RATE_HZ * LIVE_CHUNK_SECONDS
);

export interface LiveAudioSource {
  start: (onChunk: (chunk: Float32Array) => void) => Promise<void>;
  stop: () => void;
  release: () => void;
}

type RecorderResult =
  { status: 'success' } | { status: 'error'; message: string } | void;

const throwIfRecorderFailed = (result: RecorderResult) => {
  if (result && result.status === 'error') {
    throw new Error(`Recorder failed: ${result.message}`);
  }
};

export const createMicrophoneSource = (): LiveAudioSource => {
  const recorder = new AudioRecorder();
  let recording = false;

  const stop = () => {
    if (!recording) return;
    recording = false;
    try {
      recorder.stop();
    } catch (error) {
      console.error('Error stopping the live recorder:', error);
    }
  };

  return {
    start: async (onChunk) => {
      AudioManager.setAudioSessionOptions({
        iosCategory: 'playAndRecord',
        iosMode: 'spokenAudio',
      });
      await AudioManager.setAudioSessionActivity(true);
      throwIfRecorderFailed(
        recorder.onAudioReady(
          {
            sampleRate: LIVE_SAMPLE_RATE_HZ,
            bufferLength: LIVE_CHUNK_SAMPLES,
            channelCount: 1,
          },
          ({ buffer }) => {
            if (recording) onChunk(buffer.getChannelData(0));
          }
        )
      );
      recording = true;
      throwIfRecorderFailed(await recorder.start());
    },
    stop,
    release: stop,
  };
};
