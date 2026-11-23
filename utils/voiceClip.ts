import {
  MAX_VOICE_CLIP_SECONDS,
  MIN_VOICE_CLIP_SECONDS,
  VOICE_SAMPLE_RATE,
} from '../constants/read-aloud';

export interface RawAudio {
  channels: Float32Array[];
  sampleRate: number;
}

export const VOICE_CLIP_TOO_SHORT_MESSAGE = `The audio must last at least ${MIN_VOICE_CLIP_SECONDS} second.`;
export const VOICE_CLIP_EMPTY_MESSAGE = 'The audio has no sound to use.';

export class VoiceClipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VoiceClipError';
  }
}

export const clipSeconds = (samples: Float32Array): number =>
  samples.length / VOICE_SAMPLE_RATE;

export const downmixToMono = (channels: Float32Array[]): Float32Array => {
  const [first, ...rest] = channels;
  if (!first) return new Float32Array(0);
  if (rest.length === 0) return first;
  const mono = new Float32Array(first.length);
  for (let i = 0; i < mono.length; i += 1) {
    let sum = first[i]!;
    for (const channel of rest) sum += channel[i] ?? 0;
    mono[i] = sum / channels.length;
  }
  return mono;
};

export const resampleLinear = (
  samples: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array => {
  if (fromRate === toRate || samples.length === 0) return samples;
  const length = Math.floor((samples.length * toRate) / fromRate);
  const resampled = new Float32Array(length);
  const last = samples.length - 1;
  for (let i = 0; i < length; i += 1) {
    const position = (i * fromRate) / toRate;
    const before = Math.min(Math.floor(position), last);
    const after = Math.min(before + 1, last);
    const share = position - before;
    resampled[i] = samples[before]! * (1 - share) + samples[after]! * share;
  }
  return resampled;
};

export const prepareVoiceClip = ({
  channels,
  sampleRate,
}: RawAudio): Float32Array => {
  const mono = resampleLinear(
    downmixToMono(channels),
    sampleRate,
    VOICE_SAMPLE_RATE
  );
  if (mono.length === 0) throw new VoiceClipError(VOICE_CLIP_EMPTY_MESSAGE);
  if (clipSeconds(mono) < MIN_VOICE_CLIP_SECONDS) {
    throw new VoiceClipError(VOICE_CLIP_TOO_SHORT_MESSAGE);
  }
  return mono.slice(0, MAX_VOICE_CLIP_SECONDS * VOICE_SAMPLE_RATE);
};
