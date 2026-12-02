import type { VoiceCreationPhase } from '../store/customVoiceStore';
import { clipSeconds } from './voiceClip';
import {
  CUSTOM_VOICE_CHECKING_COPY,
  CUSTOM_VOICE_CREATING_COPY,
  customVoiceDownloadingCopy,
  customVoiceSampleSummary,
} from '../constants/copy/custom-voice';

export type ClipOrigin = 'recording' | 'file';

export interface Clip {
  samples: Float32Array;
  origin: ClipOrigin;
  label: string;
  transcript: string | null;
}

const SECONDS_PER_MINUTE = 60;
const CLOCK_SECONDS_DIGITS = 2;
const PERCENT = 100;

export const clockLabel = (seconds: number) => {
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / SECONDS_PER_MINUTE);
  const rest = String(whole % SECONDS_PER_MINUTE).padStart(
    CLOCK_SECONDS_DIGITS,
    '0'
  );
  return `${minutes}:${rest}`;
};

export const sampleSummary = (clip: Clip) =>
  customVoiceSampleSummary(clip.label, Math.round(clipSeconds(clip.samples)));

export const progressTextOf = (
  phase: VoiceCreationPhase,
  downloadProgress: number
) => {
  if (phase === 'downloading') {
    return customVoiceDownloadingCopy(Math.round(downloadProgress * PERCENT));
  }
  if (phase === 'transcribing') return CUSTOM_VOICE_CHECKING_COPY;
  return CUSTOM_VOICE_CREATING_COPY;
};
