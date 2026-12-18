import {
  DocumentDirectoryPath,
  ExternalDirectoryPath,
  appendFile,
  exists,
  readFile,
} from '@dr.pogodin/react-native-fs';
import { Platform } from 'react-native';
import {
  LIVE_CHUNK_SAMPLES,
  LIVE_CHUNK_SECONDS,
  type LiveAudioSource,
} from './audioSource';
import type { LiveSttEngine } from './liveTranscriber';
import type { LiveVoiceChoice } from './liveVoice';
import type { LiveTurnExtras } from './spokenStyle';

const DIRECTORY = `${
  Platform.OS === 'android'
    ? ExternalDirectoryPath || DocumentDirectoryPath
    : DocumentDirectoryPath
}/live-test`;
const SCRIPT = `${DIRECTORY}/script.json`;
const RESULTS = `${DIRECTORY}/results.jsonl`;
const ROOM_RECORDING = `${DIRECTORY}/room.pcm`;
const LEADING_SILENCE_CHUNKS = 4;
const INT16_SCALE = 32768;
const BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export interface LiveTestScript {
  clips: string[];
  engine?: LiveSttEngine;
  language?: string;
  extras?: Partial<LiveTurnExtras>;
  voice?: Partial<LiveVoiceChoice>;
  web?: boolean;
  microphone?: boolean;
  recordRoom?: boolean;
}

export interface ScriptedSource extends LiveAudioSource {
  currentClip: () => string | null;
}

export const bytesFromBase64 = (encoded: string): Uint8Array => {
  const clean = encoded.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let written = 0;
  for (let i = 0; i + 1 < clean.length; i += 4) {
    const a = BASE64.indexOf(clean[i]);
    const b = BASE64.indexOf(clean[i + 1]);
    const c = i + 2 < clean.length ? BASE64.indexOf(clean[i + 2]) : -1;
    const d = i + 3 < clean.length ? BASE64.indexOf(clean[i + 3]) : -1;
    bytes[written++] = (a << 2) | (b >> 4);
    if (c >= 0) bytes[written++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) bytes[written++] = ((c & 3) << 6) | d;
  }
  return bytes.subarray(0, written);
};

export const samplesFromPcm16 = (bytes: Uint8Array): Float32Array => {
  const samples = new Float32Array(Math.floor(bytes.length / 2));
  for (let i = 0; i < samples.length; i++) {
    const value = bytes[2 * i] | (bytes[2 * i + 1] << 8);
    samples[i] =
      (value >= INT16_SCALE ? value - 2 * INT16_SCALE : value) / INT16_SCALE;
  }
  return samples;
};

export const readLiveTestScript = async (): Promise<LiveTestScript | null> => {
  try {
    if (!(await exists(SCRIPT))) return null;
    const script = JSON.parse(await readFile(SCRIPT, 'utf8')) as LiveTestScript;
    return Array.isArray(script.clips) && script.clips.length ? script : null;
  } catch {
    return null;
  }
};

export const appendLiveTestResult = (result: object): Promise<void> =>
  appendFile(RESULTS, `${JSON.stringify(result)}\n`, 'utf8').catch((error) => {
    console.error('Error writing a live test result:', error);
  });

export const createScriptedSource = (
  script: LiveTestScript,
  onExhausted: () => void
): ScriptedSource => {
  let next = 0;
  let playing: string | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  return {
    currentClip: () => playing,
    stop,
    release: stop,
    start: async (onChunk) => {
      stop();
      if (next >= script.clips.length) {
        playing = null;
        onExhausted();
        return;
      }
      playing = script.clips[next++];
      const samples = samplesFromPcm16(
        bytesFromBase64(await readFile(`${DIRECTORY}/${playing}`, 'base64'))
      );
      appendLiveTestResult({
        clipLoaded: playing,
        samples: samples.length,
        peak: samples.reduce((top, value) => Math.max(top, Math.abs(value)), 0),
        at: Date.now(),
      });
      let chunkIndex = -LEADING_SILENCE_CHUNKS;
      timer = setInterval(() => {
        const from = chunkIndex * LIVE_CHUNK_SAMPLES;
        chunkIndex += 1;
        const chunk = new Float32Array(LIVE_CHUNK_SAMPLES);
        if (from >= 0 && from < samples.length) {
          chunk.set(samples.subarray(from, from + LIVE_CHUNK_SAMPLES));
        }
        onChunk(chunk);
      }, LIVE_CHUNK_SECONDS * 1000);
    },
  };
};

const base64FromBytes = (bytes: Uint8Array) => {
  let encoded = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const first = bytes[i];
    const second = bytes[i + 1] ?? 0;
    const third = bytes[i + 2] ?? 0;
    encoded += BASE64[first >> 2];
    encoded += BASE64[((first & 3) << 4) | (second >> 4)];
    encoded +=
      i + 1 < bytes.length ? BASE64[((second & 15) << 2) | (third >> 6)] : '=';
    encoded += i + 2 < bytes.length ? BASE64[third & 63] : '=';
  }
  return encoded;
};

const ROOM_FLUSH_CHUNKS = 20;

const pcm16Base64 = (samples: Float32Array): string => {
  const bytes = new Uint8Array(samples.length * 2);
  samples.forEach((value, index) => {
    const scaled = Math.max(
      -INT16_SCALE,
      Math.min(INT16_SCALE - 1, Math.round(value * INT16_SCALE))
    );
    bytes[index * 2] = scaled & 255;
    bytes[index * 2 + 1] = (scaled >> 8) & 255;
  });
  return base64FromBytes(bytes);
};

export const saveLiveTestSound = (name: string, samples: Float32Array) =>
  appendFile(`${DIRECTORY}/${name}.pcm`, pcm16Base64(samples), 'base64').catch(
    (error) => console.error('Saving a test sound failed:', error)
  );

export const recordingTheRoom = (source: LiveAudioSource): LiveAudioSource => {
  let pending: Float32Array[] = [];
  let writing: Promise<void> = Promise.resolve();
  let started = false;
  const flush = () => {
    const chunks = pending;
    pending = [];
    const samples = chunks.reduce((total, chunk) => total + chunk.length, 0);
    const bytes = new Uint8Array(samples * 2);
    let at = 0;
    for (const chunk of chunks) {
      for (const value of chunk) {
        const scaled = Math.max(
          -INT16_SCALE,
          Math.min(INT16_SCALE - 1, Math.round(value * INT16_SCALE))
        );
        bytes[at++] = scaled & 255;
        bytes[at++] = (scaled >> 8) & 255;
      }
    }
    writing = writing
      .then(() => appendFile(ROOM_RECORDING, base64FromBytes(bytes), 'base64'))
      .catch((error) => console.error('Room recording failed:', error));
  };
  let forward: ((chunk: Float32Array) => void) | null = null;
  return {
    start: async (onChunk) => {
      forward = onChunk;
      if (started) return;
      started = true;
      await source.start((chunk) => {
        pending.push(chunk.slice());
        if (pending.length >= ROOM_FLUSH_CHUNKS) flush();
        forward?.(chunk);
      });
    },
    stop: () => {
      forward = null;
    },
    release: () => {
      flush();
      source.release();
    },
  };
};
