import { AudioManager, AudioRecorder } from 'react-native-audio-api';
import type { OnAudioReadyEventType } from 'react-native-audio-api/lib/typescript/events/types';
import { useSTTStore } from '../../../store/sttStore';
import { prepareRecordedClip, VoiceClipError } from './voiceClip';
import {
  customVoiceRecorderFailureMessage,
  MICROPHONE_DENIED_MESSAGE,
} from '../../../constants/copy/custom-voice';
import {
  MAX_VOICE_CLIP_SECONDS,
  VOICE_RECORDING_BUFFER_SAMPLES,
  VOICE_SAMPLE_RATE,
} from '../../../constants/read-aloud';

export interface VoiceRecording {
  start: () => Promise<void>;
  stop: () => Promise<Float32Array>;
  abort: () => Promise<void>;
}

interface Listeners {
  onSeconds: (seconds: number) => void;
  onLimit: () => void;
}

const failureOf = (
  result: { status: 'success' } | { status: 'error'; message: string } | void
) => {
  if (result && result.status === 'error') {
    throw new VoiceClipError(customVoiceRecorderFailureMessage(result.message));
  }
};

const concatenated = (chunks: Float32Array[], total: number) => {
  const merged = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
};

export const createVoiceRecording = ({
  onSeconds,
  onLimit,
}: Listeners): VoiceRecording => {
  const recorder = new AudioRecorder();
  let chunks: Float32Array[] = [];
  let total = 0;
  let sampleRate = VOICE_SAMPLE_RATE;
  let claim = 0;
  let sessionHeld = false;
  let active = false;
  let halted = false;
  let limitReached = false;

  const releaseSession = () => {
    if (!sessionHeld) return;
    sessionHeld = false;
    if (useSTTStore.getState().audioSessionOwner !== claim) return;
    AudioManager.setAudioSessionActivity(false);
  };

  const discardSamples = () => {
    chunks = [];
    total = 0;
  };

  const collect = ({ buffer }: OnAudioReadyEventType) => {
    if (!active || limitReached) return;
    const samples = Float32Array.from(buffer.getChannelData(0));
    sampleRate = buffer.sampleRate;
    chunks.push(samples);
    total += samples.length;
    const seconds = total / sampleRate;
    onSeconds(seconds);
    if (seconds < MAX_VOICE_CLIP_SECONDS || limitReached) return;
    limitReached = true;
    onLimit();
  };

  const unwind = async () => {
    active = false;
    discardSamples();
    try {
      await recorder.stop();
    } finally {
      releaseSession();
    }
  };

  const start = async () => {
    const permission = await AudioManager.requestRecordingPermissions();
    if (halted) return;
    if (permission !== 'Granted') {
      throw new VoiceClipError(MICROPHONE_DENIED_MESSAGE);
    }
    discardSamples();
    limitReached = false;
    claim = useSTTStore.getState().claimAudioSession();
    sessionHeld = true;
    try {
      AudioManager.setAudioSessionOptions({
        iosCategory: 'playAndRecord',
        iosMode: 'spokenAudio',
      });
      await AudioManager.setAudioSessionActivity(true);
      if (halted) {
        await unwind();
        return;
      }
      failureOf(
        recorder.onAudioReady(
          {
            sampleRate: VOICE_SAMPLE_RATE,
            bufferLength: VOICE_RECORDING_BUFFER_SAMPLES,
            channelCount: 1,
          },
          collect
        )
      );
      active = true;
      failureOf(await recorder.start());
      if (halted) await unwind();
    } catch (error) {
      active = false;
      releaseSession();
      throw error;
    }
  };

  const halt = async () => {
    halted = true;
    active = false;
    try {
      await recorder.stop();
    } finally {
      releaseSession();
    }
  };

  const stop = async () => {
    await halt();
    return prepareRecordedClip({
      channels: [concatenated(chunks, total)],
      sampleRate,
    });
  };

  const abort = async () => {
    await halt();
    discardSamples();
  };

  return { start, stop, abort };
};
