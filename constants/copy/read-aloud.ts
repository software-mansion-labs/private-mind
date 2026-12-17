import type { ReadAloudPhase } from '../../store/readAloudStore';

export interface PlaybackClockCopy {
  elapsed: string;
  position: string;
  downloaded: string | null;
}

const PILL_PREPARING = 'Preparing…';
const PILL_SPOKEN_PREPARING = 'Preparing';
const PILL_STOP = 'Stop';
const PILL_DOWNLOADING = 'Downloading…';
const PILL_SPOKEN_DOWNLOADING = 'Downloading voice';

export const playbackPositionCopy = (elapsed: string, total: string): string =>
  `${elapsed} of ${total}`;

export const PILL_STATUS: Record<
  ReadAloudPhase,
  (clock: PlaybackClockCopy) => string
> = {
  idle: () => '',
  downloading: () => PILL_DOWNLOADING,
  preparing: () => PILL_PREPARING,
  synthesizing: () => PILL_PREPARING,
  speaking: ({ elapsed }) => elapsed,
  buffering: ({ elapsed }) => elapsed,
  paused: ({ elapsed }) => elapsed,
  finished: () => 'Play again',
};

export const PILL_STATUS_DETAIL: Record<
  ReadAloudPhase,
  (clock: PlaybackClockCopy) => string | null
> = {
  idle: () => null,
  downloading: ({ downloaded }) => downloaded,
  preparing: () => null,
  synthesizing: () => null,
  speaking: () => null,
  buffering: () => null,
  paused: () => null,
  finished: () => null,
};

export const PILL_SPOKEN_STATUS: Record<
  ReadAloudPhase,
  (clock: PlaybackClockCopy) => string
> = {
  idle: () => '',
  downloading: ({ downloaded }) =>
    downloaded
      ? `${PILL_SPOKEN_DOWNLOADING}, ${downloaded}`
      : PILL_SPOKEN_DOWNLOADING,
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

export const READ_ALOUD_BUTTON_LABELS: Record<ReadAloudPhase, string> = {
  idle: 'Listen',
  downloading: 'Preparing',
  preparing: 'Preparing',
  synthesizing: 'Preparing',
  buffering: 'Preparing',
  speaking: 'Playing',
  paused: 'Paused',
  finished: 'Listen again',
};

export const READ_ALOUD_MODEL_FILES_LABEL = 'Voice';
export const READ_ALOUD_MODEL_DESCRIPTION =
  'Runs on this phone. Nothing you listen to leaves the device.';
export const READ_ALOUD_FAILED_MESSAGE =
  'Could not play this answer. Try again.';
export const READ_ALOUD_DICTATING_MESSAGE =
  'Finish dictating before listening.';
export const READ_ALOUD_BUSY_MESSAGE =
  'Wait until the model has finished, then try again.';
export const READ_ALOUD_NO_MEMORY_MESSAGE =
  'Not enough free memory to read this answer aloud. Close other apps or switch to a smaller model.';
export const READ_ALOUD_SLOW_NOTICE_MESSAGE =
  'Listening starts after a short wait on this phone.';
export const READ_ALOUD_TOO_SLOW_NOTICE_MESSAGE =
  'Listening is too slow on this phone, so it has been turned off. You can turn it back on in Settings.';
export const READ_ALOUD_DOWNLOAD_SHEET_TITLE = 'Download read-aloud voice';
export const readAloudDownloadLanguageCopy = (language: string): string =>
  `Language: ${language}`;
export const readAloudDownloadSheetBody = (size: string): string =>
  `To read answers aloud, Private Mind needs to download the on-device voice model once (~${size}). It runs on this phone, so nothing you listen to leaves the device.`;
export const READ_ALOUD_DOWNLOADING_SHEET_BODY =
  'You can close this sheet. The download keeps going and the answer starts playing when it is ready.';
export const READ_ALOUD_STARTING_FEATURE_NAME = 'Read aloud';
export const READ_ALOUD_STARTING_FEATURE_DESCRIPTION = 'Listen to answers';
export const READ_ALOUD_DOWNLOAD_ACTION = 'Download';
export const READ_ALOUD_DOWNLOAD_CANCEL = 'Cancel';

export const READ_ALOUD_MODEL_DOWNLOAD_INCOMPLETE_MESSAGE =
  'The read-aloud model download did not finish.';
