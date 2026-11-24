import {
  MAX_VOICE_CLIP_SECONDS,
  MIN_VOICE_CLIP_SECONDS,
  VOICE_CLIP_FRAME_SECONDS,
  VOICE_CLIP_MIN_RMS,
  VOICE_CLIP_MIN_SPEECH_FRAMES,
  VOICE_CLIP_PADDING_SECONDS,
  VOICE_CLIP_SPEECH_SHARE_OF_PEAK,
  VOICE_SAMPLE_RATE,
} from '../constants/read-aloud';

export interface RawAudio {
  channels: Float32Array[];
  sampleRate: number;
}

export const VOICE_CLIP_TOO_SHORT_MESSAGE = `The audio must last at least ${MIN_VOICE_CLIP_SECONDS} second.`;
export const VOICE_CLIP_EMPTY_MESSAGE = 'The audio has no sound to use.';

export const VOICE_CLIP_SILENT_MESSAGE =
  'The audio is silent or too quiet. Record closer to the microphone, or choose another file.';

export class VoiceClipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VoiceClipError';
  }
}

export const clipSeconds = (samples: Float32Array): number =>
  samples.length / VOICE_SAMPLE_RATE;

export const rmsOf = (samples: Float32Array): number => {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
};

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

const FRAME_SAMPLES = Math.round(VOICE_CLIP_FRAME_SECONDS * VOICE_SAMPLE_RATE);
const PADDING_SAMPLES = Math.round(
  VOICE_CLIP_PADDING_SECONDS * VOICE_SAMPLE_RATE
);

const frameLoudness = (samples: Float32Array): number[] =>
  Array.from({ length: Math.ceil(samples.length / FRAME_SAMPLES) }, (_, i) =>
    rmsOf(samples.subarray(i * FRAME_SAMPLES, (i + 1) * FRAME_SAMPLES))
  );

const firstSpeechRun = (voiced: boolean[]): number => {
  let run = 0;
  for (let i = 0; i < voiced.length; i += 1) {
    run = voiced[i] ? run + 1 : 0;
    if (run === VOICE_CLIP_MIN_SPEECH_FRAMES) return i - run + 1;
  }
  return -1;
};

export const trimSilence = (samples: Float32Array): Float32Array => {
  const loudness = frameLoudness(samples);
  const peak = loudness.reduce((loudest, level) => Math.max(loudest, level), 0);
  const threshold = Math.max(
    VOICE_CLIP_MIN_RMS,
    peak * VOICE_CLIP_SPEECH_SHARE_OF_PEAK
  );
  const voiced = loudness.map((level) => level >= threshold);
  const firstFrame = firstSpeechRun(voiced);
  if (firstFrame < 0) return samples;
  const lastFrame = voiced.length - 1 - firstSpeechRun([...voiced].reverse());
  const start = Math.max(0, firstFrame * FRAME_SAMPLES - PADDING_SAMPLES);
  const end = Math.min(
    samples.length,
    (lastFrame + 1) * FRAME_SAMPLES + PADDING_SAMPLES
  );
  return samples.slice(start, end);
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
  const kept = trimSilence(
    trimSilence(mono).slice(0, MAX_VOICE_CLIP_SECONDS * VOICE_SAMPLE_RATE)
  );
  if (clipSeconds(kept) < MIN_VOICE_CLIP_SECONDS) {
    throw new VoiceClipError(VOICE_CLIP_TOO_SHORT_MESSAGE);
  }
  if (rmsOf(kept) < VOICE_CLIP_MIN_RMS) {
    throw new VoiceClipError(VOICE_CLIP_SILENT_MESSAGE);
  }
  return kept;
};
