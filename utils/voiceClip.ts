import {
  MAX_VOICE_CLIP_SECONDS,
  MIN_VOICE_CLIP_SECONDS,
  VOICE_CLIP_CUT_GAP_SECONDS,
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

export const VOICE_RECORDING_CUT_MESSAGE =
  'Pause briefly before and after reading, then try again.';
export const VOICE_FILE_NO_PAUSE_MESSAGE =
  'Choose audio with short pauses between sentences.';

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
const CUT_GAP_FRAMES = Math.ceil(
  VOICE_CLIP_CUT_GAP_SECONDS / VOICE_CLIP_FRAME_SECONDS
);
const MAX_CLIP_SAMPLES = MAX_VOICE_CLIP_SECONDS * VOICE_SAMPLE_RATE;

interface SpeechSpan {
  start: number;
  end: number;
  voicedFrames: number;
}

interface SpeechCut {
  start: number;
  end: number;
  droppedSpeech: boolean;
}

const frameLoudness = (samples: Float32Array): number[] =>
  Array.from({ length: Math.ceil(samples.length / FRAME_SAMPLES) }, (_, i) =>
    rmsOf(samples.subarray(i * FRAME_SAMPLES, (i + 1) * FRAME_SAMPLES))
  );

const voicedFrames = (samples: Float32Array): boolean[] => {
  const loudness = frameLoudness(samples);
  const peak = loudness.reduce((loudest, level) => Math.max(loudest, level), 0);
  const threshold = Math.max(
    VOICE_CLIP_MIN_RMS,
    peak * VOICE_CLIP_SPEECH_SHARE_OF_PEAK
  );
  return loudness.map((level) => level >= threshold);
};

const speechSpans = (voiced: boolean[]): SpeechSpan[] => {
  const spans: SpeechSpan[] = [];
  let silentRun = CUT_GAP_FRAMES;
  voiced.forEach((isVoiced, frame) => {
    if (!isVoiced) {
      silentRun += 1;
      return;
    }
    const current = spans[spans.length - 1];
    if (current && silentRun < CUT_GAP_FRAMES) {
      current.end = frame + 1;
      current.voicedFrames += 1;
    } else {
      spans.push({ start: frame, end: frame + 1, voicedFrames: 1 });
    }
    silentRun = 0;
  });
  return spans.filter(
    (span) => span.voicedFrames >= VOICE_CLIP_MIN_SPEECH_FRAMES
  );
};

const spansOf = (samples: Float32Array) => speechSpans(voicedFrames(samples));

const pausedAroundEdges =
  (frames: number) =>
  (span: SpeechSpan): boolean =>
    span.start >= CUT_GAP_FRAMES && frames - span.end >= CUT_GAP_FRAMES;

const cutAtPauses = (samples: Float32Array): SpeechCut | null => {
  const spans = spansOf(samples);
  if (spans.length === 0) throw new VoiceClipError(VOICE_CLIP_SILENT_MESSAGE);
  const clean = spans.filter(
    pausedAroundEdges(Math.ceil(samples.length / FRAME_SAMPLES))
  );
  const [first] = clean;
  if (!first) return null;
  const start = Math.max(0, first.start * FRAME_SAMPLES - PADDING_SAMPLES);
  const endOf = (span: SpeechSpan) =>
    Math.min(samples.length, span.end * FRAME_SAMPLES + PADDING_SAMPLES);
  const fitting = clean.filter(
    (span) => endOf(span) - start <= MAX_CLIP_SAMPLES
  );
  const last = fitting[fitting.length - 1];
  if (!last) return null;
  return {
    start,
    end: endOf(last),
    droppedSpeech: fitting.length < spans.length,
  };
};

const monoVoiceSamples = ({ channels, sampleRate }: RawAudio): Float32Array => {
  const mono = resampleLinear(
    downmixToMono(channels),
    sampleRate,
    VOICE_SAMPLE_RATE
  );
  if (mono.length === 0) throw new VoiceClipError(VOICE_CLIP_EMPTY_MESSAGE);
  return mono;
};

const checkedClip = (kept: Float32Array): Float32Array => {
  if (clipSeconds(kept) < MIN_VOICE_CLIP_SECONDS) {
    throw new VoiceClipError(VOICE_CLIP_TOO_SHORT_MESSAGE);
  }
  if (rmsOf(kept) < VOICE_CLIP_MIN_RMS) {
    throw new VoiceClipError(VOICE_CLIP_SILENT_MESSAGE);
  }
  return kept;
};

export const prepareRecordedClip = (raw: RawAudio): Float32Array => {
  const mono = monoVoiceSamples(raw);
  const cut = cutAtPauses(mono);
  if (!cut || cut.droppedSpeech) {
    throw new VoiceClipError(VOICE_RECORDING_CUT_MESSAGE);
  }
  return checkedClip(mono.slice(cut.start, cut.end));
};

export const prepareFileClip = (raw: RawAudio): Float32Array => {
  const mono = monoVoiceSamples(raw);
  const cut = cutAtPauses(mono);
  if (!cut) throw new VoiceClipError(VOICE_FILE_NO_PAUSE_MESSAGE);
  return checkedClip(mono.slice(cut.start, cut.end));
};

export const splitAtPause = (
  samples: Float32Array
): [Float32Array, Float32Array] | null => {
  const spans = spansOf(samples);
  const middle = samples.length / 2;
  const splits = spans
    .slice(1)
    .map((span, i) =>
      Math.round(((spans[i]!.end + span.start) / 2) * FRAME_SAMPLES)
    );
  if (splits.length === 0) return null;
  const nearestMiddle = splits.reduce((best, split) =>
    Math.abs(split - middle) < Math.abs(best - middle) ? split : best
  );
  return [samples.slice(0, nearestMiddle), samples.slice(nearestMiddle)];
};
