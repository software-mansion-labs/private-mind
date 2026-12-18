import type { ReadAloudQuality } from '../../constants/read-aloud';
import type { LiveOpener } from '../read-aloud/liveSpeech';

export interface LiveVoiceChoice {
  alwaysWhileWriting: boolean;
  afterWritten: boolean;
  probeBrokenSegments: boolean;
  quality: ReadAloudQuality | null;
  opener: LiveOpener | null;
  openingChunkSeconds: number | null;
}

const LIVE_OPENING_CHUNK_SECONDS = 2.5;

export const LIVE_MODE_VOICE: LiveVoiceChoice = {
  alwaysWhileWriting: true,
  afterWritten: false,
  probeBrokenSegments: false,
  quality: null,
  opener: null,
  openingChunkSeconds: LIVE_OPENING_CHUNK_SECONDS,
};

let choice: LiveVoiceChoice = LIVE_MODE_VOICE;

export const setLiveVoice = (chosen: Partial<LiveVoiceChoice>) => {
  choice = { ...LIVE_MODE_VOICE, ...chosen };
};

export const liveVoice = (): LiveVoiceChoice => choice;
