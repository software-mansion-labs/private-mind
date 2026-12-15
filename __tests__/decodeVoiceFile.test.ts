import { decodeAudioData } from 'react-native-audio-api';
import {
  decodePickedVoiceFile,
  decodeVoiceFile,
} from '../utils/read-aloud/custom-voice/decodeVoiceFile';
import {
  VOICE_FILE_TOO_LARGE_MESSAGE,
  VOICE_FILE_TOO_LITTLE_SPEECH_MESSAGE,
} from '../constants/copy/custom-voice';
import { existingFiles, fileSizes } from '../__mocks__/expo-file-system';
import { clipSeconds } from '../utils/read-aloud/custom-voice/voiceClip';
import { VOICE_FILE_MAX_BYTES } from '../constants/read-aloud';

const PAUSE_SECONDS = 0.5;
const PADDING_SECONDS = 0.15;
const PHRASE_SECONDS = 4;

const readingOf = (seconds: number, rate: number, level: number) => {
  const pause = Math.round(PAUSE_SECONDS * rate);
  const samples = new Float32Array(Math.round(seconds * rate) + 2 * pause);
  for (let start = pause; start < samples.length - pause;) {
    const end = Math.min(
      start + Math.round(PHRASE_SECONDS * rate),
      samples.length - pause
    );
    samples.fill(level, start, end);
    start = end + pause;
  }
  return samples;
};

const buffer = (channels: number, seconds: number, rate: number) => ({
  numberOfChannels: channels,
  sampleRate: rate,
  getChannelData: (index: number) =>
    readingOf(seconds, rate, index === 0 ? 0.2 : 0.6),
});

const keptSeconds = (seconds: number) => seconds + 2 * PADDING_SECONDS;

describe('decodeVoiceFile', () => {
  it('asks the decoder for 24 kHz and downmixes the channels', async () => {
    (decodeAudioData as jest.Mock).mockResolvedValue(buffer(2, 4, 24_000));
    const clip = await decodeVoiceFile('file:///cache/voice.m4a');

    expect(decodeAudioData).toHaveBeenCalledWith(
      'file:///cache/voice.m4a',
      24_000
    );
    expect(clipSeconds(clip)).toBeCloseTo(keptSeconds(4), 5);
    expect(clip[Math.round(PADDING_SECONDS * 24_000) + 10]).toBeCloseTo(0.4, 5);
  });

  it('resamples when the decoder ignored the requested rate', async () => {
    (decodeAudioData as jest.Mock).mockResolvedValue(buffer(1, 4, 44_100));
    const clip = await decodeVoiceFile('file:///cache/voice.mp3');
    expect(clipSeconds(clip)).toBeCloseTo(keptSeconds(4), 2);
  });

  it('cuts a long file at the last pause within twenty seconds', async () => {
    (decodeAudioData as jest.Mock).mockResolvedValue(buffer(1, 90, 24_000));
    const clip = await decodeVoiceFile('file:///cache/long.wav');
    expect(clipSeconds(clip)).toBeCloseTo(
      keptSeconds(4 * PHRASE_SECONDS + 3 * PAUSE_SECONDS),
      5
    );
  });

  it('rejects a file with less than a second of speech', async () => {
    (decodeAudioData as jest.Mock).mockResolvedValue(buffer(1, 0.4, 24_000));
    await expect(decodeVoiceFile('file:///cache/blip.wav')).rejects.toThrow(
      VOICE_FILE_TOO_LITTLE_SPEECH_MESSAGE
    );
  });

  it('refuses a file above the size cap before decoding it', async () => {
    fileSizes.set('file:///cache/huge.wav', VOICE_FILE_MAX_BYTES + 1);
    (decodeAudioData as jest.Mock).mockClear();
    await expect(decodeVoiceFile('file:///cache/huge.wav')).rejects.toThrow(
      VOICE_FILE_TOO_LARGE_MESSAGE
    );
    expect(decodeAudioData).not.toHaveBeenCalled();
  });

  it('accepts a file exactly at the size cap', async () => {
    fileSizes.set('file:///cache/edge.wav', VOICE_FILE_MAX_BYTES);
    (decodeAudioData as jest.Mock).mockResolvedValue(buffer(1, 2, 24_000));
    const clip = await decodeVoiceFile('file:///cache/edge.wav');
    expect(clipSeconds(clip)).toBeCloseTo(keptSeconds(2), 5);
  });

  describe('decodePickedVoiceFile', () => {
    const uri = 'file:///cache/picked.m4a';

    beforeEach(() => {
      existingFiles.add(uri);
    });

    it('removes the cache copy after decoding', async () => {
      (decodeAudioData as jest.Mock).mockResolvedValue(buffer(1, 2, 24_000));
      await decodePickedVoiceFile(uri);
      expect(existingFiles.has(uri)).toBe(false);
    });

    it('removes the cache copy when decoding fails', async () => {
      (decodeAudioData as jest.Mock).mockRejectedValue(new Error('bad file'));
      await expect(decodePickedVoiceFile(uri)).rejects.toThrow('bad file');
      expect(existingFiles.has(uri)).toBe(false);
    });

    it('removes the cache copy of a file that was too large', async () => {
      fileSizes.set(uri, VOICE_FILE_MAX_BYTES + 1);
      await expect(decodePickedVoiceFile(uri)).rejects.toThrow(
        VOICE_FILE_TOO_LARGE_MESSAGE
      );
      expect(existingFiles.has(uri)).toBe(false);
      fileSizes.delete(uri);
    });
  });
});
