import { REVERB_FRAME_RATE, speech } from 'react-native-executorch';
import {
  REVERB_ENDCUT_SECONDS,
  REVERB_MAX_CHUNK_SECONDS,
  REVERB_MIN_CHUNK_FRAMES,
  REVERB_PAUSE_SECONDS,
} from '../constants/read-aloud';

export interface VoiceReference {
  transcript: string;
  frames: number;
  speechFrames?: number;
}

export interface SpeechEstimateInput {
  segments: string[];
  voice: VoiceReference;
  speed: number;
  maxChunkSeconds?: number;
}

const WHITESPACE = /\s+/;
const TRAILING_CLOSERS = /[\s"'”’»)\]}]+$/u;
const ELLIPSIS = '...';

const roundHalfEven = (value: number): number => {
  const rounded = Math.round(value);
  return rounded - value === 0.5 && rounded % 2 !== 0 ? rounded - 1 : rounded;
};

const normalized = (text: string): string =>
  text.split(WHITESPACE).filter(Boolean).join(' ');

export const pauseAfterChunk = (chunk: string): number => {
  const end = chunk.replace(TRAILING_CLOSERS, '');
  const mark = end.endsWith(ELLIPSIS) ? ELLIPSIS : end.slice(-1);
  return REVERB_PAUSE_SECONDS[mark] ?? 0;
};

const estimateSegmentChunks = (
  segment: string,
  {
    voice,
    speed,
    maxChunkSeconds = REVERB_MAX_CHUNK_SECONDS,
  }: Omit<SpeechEstimateInput, 'segments'>
): number[] => {
  const paceFrames = Math.min(voice.speechFrames ?? voice.frames, voice.frames);
  const targetFrames = (chunk: string) =>
    speech.estimateTargetFrames(chunk, voice.transcript, paceFrames) / speed;
  const chunks = speech.partitionReverbText(
    normalized(segment),
    (chunk) => targetFrames(chunk) / REVERB_FRAME_RATE,
    { maxDuration: maxChunkSeconds }
  );
  return chunks.map((chunk) => {
    const frames = Math.max(
      roundHalfEven(targetFrames(chunk)),
      REVERB_MIN_CHUNK_FRAMES
    );
    const audio = Math.max(
      0,
      frames / REVERB_FRAME_RATE - REVERB_ENDCUT_SECONDS
    );
    return audio + pauseAfterChunk(chunk);
  });
};

const sumOf = (values: number[]): number =>
  values.reduce((total, value) => total + value, 0);

export const estimateChunkSeconds = (input: SpeechEstimateInput): number[][] =>
  input.segments.map((segment) =>
    segment.trim().length > 0 ? estimateSegmentChunks(segment, input) : []
  );

export const estimateSpeechSeconds = (input: SpeechEstimateInput): number =>
  sumOf(estimateChunkSeconds(input).map(sumOf));

export const tryEstimateChunkSeconds = (
  input: SpeechEstimateInput
): number[][] | null => {
  try {
    const chunks = estimateChunkSeconds(input);
    return chunks.every((segment) => segment.every(Number.isFinite))
      ? chunks
      : null;
  } catch {
    return null;
  }
};
