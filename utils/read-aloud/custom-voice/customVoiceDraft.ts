import type { VoiceCreationPhase } from '../../../store/customVoiceStore';
import { clipSeconds } from './voiceClip';
import {
  CUSTOM_VOICE_CHECKING_COPY,
  CUSTOM_VOICE_CREATING_COPY,
  customVoiceDownloadingCopy,
  customVoiceSampleSummary,
} from '../../../constants/copy/custom-voice';

export type ClipOrigin = 'recording' | 'file';

export interface Clip {
  samples: Float32Array;
  origin: ClipOrigin;
  label: string;
  transcript: string | null;
}

const PERCENT = 100;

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
