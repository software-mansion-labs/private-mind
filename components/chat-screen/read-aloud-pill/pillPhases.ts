import type { ReadAloudPhase } from '../../../store/readAloudStore';

export type MainAction = 'spinner' | 'pause' | 'play' | 'replay';
export type FillSource = 'none' | 'download' | 'playback' | 'full';
export type FillTone = 'accent' | 'neutral' | 'finished';
export type StatusKind = 'word' | 'clock';
export type RingMode = 'hidden' | 'loading' | 'playing' | 'paused' | 'finished';

export const PILL_HEIGHT = 56;
export const PILL_RESIZE_MS = 220;
export const PILL_CROSSFADE_MS = 160;

export const STATUS_KIND: Record<ReadAloudPhase, StatusKind> = {
  idle: 'word',
  downloading: 'clock',
  preparing: 'word',
  synthesizing: 'word',
  speaking: 'clock',
  buffering: 'clock',
  paused: 'clock',
  finished: 'word',
};

export const MAIN_ACTION: Record<ReadAloudPhase, MainAction> = {
  idle: 'pause',
  downloading: 'spinner',
  preparing: 'spinner',
  synthesizing: 'spinner',
  speaking: 'pause',
  buffering: 'spinner',
  paused: 'play',
  finished: 'replay',
};

export const RING_MODES: Record<ReadAloudPhase, RingMode> = {
  idle: 'hidden',
  downloading: 'loading',
  preparing: 'loading',
  synthesizing: 'loading',
  speaking: 'playing',
  buffering: 'loading',
  paused: 'paused',
  finished: 'finished',
};

export const FILL_SOURCES: Record<ReadAloudPhase, FillSource> = {
  idle: 'none',
  downloading: 'download',
  preparing: 'none',
  synthesizing: 'none',
  speaking: 'playback',
  buffering: 'playback',
  paused: 'playback',
  finished: 'full',
};

export const FILL_TONES: Record<ReadAloudPhase, FillTone> = {
  idle: 'accent',
  downloading: 'accent',
  preparing: 'accent',
  synthesizing: 'accent',
  speaking: 'accent',
  buffering: 'accent',
  paused: 'neutral',
  finished: 'finished',
};

export const SHOWS_SWEEP: Record<ReadAloudPhase, boolean> = {
  idle: false,
  downloading: false,
  preparing: false,
  synthesizing: false,
  speaking: false,
  buffering: true,
  paused: false,
  finished: false,
};

export const fillFractionOf = (
  source: FillSource,
  playbackFraction: number,
  downloadProgress: number
): number => {
  if (source === 'full') return 1;
  if (source === 'playback') return playbackFraction;
  if (source === 'download') return downloadProgress;
  return 0;
};

export const toPercentWidth = (fraction: number) =>
  `${Math.min(1, Math.max(0, fraction)) * 100}%` as const;

export const widestDigitsOf = (text: string): string =>
  text.replace(/\d/g, '0');
