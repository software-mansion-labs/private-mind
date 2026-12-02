import type { ReadAloudPhase } from '../../store/readAloudStore';

export interface PlaybackClockCopy {
  elapsed: string;
  position: string;
}

const PILL_PREPARING = 'Preparing…';
const PILL_SPOKEN_PREPARING = 'Preparing';
const PILL_STOP = 'Stop';

export const playbackPositionCopy = (elapsed: string, total: string): string =>
  `${elapsed} of ${total}`;

export const PILL_STATUS: Record<
  ReadAloudPhase,
  (clock: PlaybackClockCopy) => string
> = {
  idle: () => '',
  downloading: () => PILL_PREPARING,
  preparing: () => PILL_PREPARING,
  synthesizing: () => PILL_PREPARING,
  speaking: ({ elapsed }) => elapsed,
  buffering: ({ elapsed }) => elapsed,
  paused: ({ elapsed }) => elapsed,
  finished: () => 'Play again',
};

export const PILL_SPOKEN_STATUS: Record<
  ReadAloudPhase,
  (clock: PlaybackClockCopy) => string
> = {
  idle: () => '',
  downloading: () => PILL_SPOKEN_PREPARING,
  preparing: () => PILL_SPOKEN_PREPARING,
  synthesizing: () => PILL_SPOKEN_PREPARING,
  speaking: ({ position }) => `Playing, ${position}`,
  buffering: ({ position }) => `Preparing more, ${position}`,
  paused: ({ position }) => `Paused, ${position}`,
  finished: () => 'Finished',
};

export const PILL_PHASE_ANNOUNCEMENTS: Record<ReadAloudPhase, string> = {
  idle: '',
  downloading: 'Downloading voice',
  preparing: 'Getting ready',
  synthesizing: 'Preparing audio',
  speaking: 'Playing',
  buffering: 'Preparing more',
  paused: 'Paused',
  finished: 'Finished',
};

export const PILL_MAIN_LABELS: Record<ReadAloudPhase, string> = {
  idle: 'Pause',
  downloading: 'Downloading voice',
  preparing: 'Getting ready',
  synthesizing: 'Preparing audio',
  speaking: 'Pause',
  buffering: 'Preparing more speech',
  paused: 'Resume',
  finished: 'Play again',
};

export const PILL_CLOSE_LABELS: Record<ReadAloudPhase, string> = {
  idle: PILL_STOP,
  downloading: PILL_STOP,
  preparing: PILL_STOP,
  synthesizing: PILL_STOP,
  speaking: PILL_STOP,
  buffering: PILL_STOP,
  paused: PILL_STOP,
  finished: 'Close',
};
