import { decodeAudioData } from 'react-native-audio-api';
import {
  decodePickedVoiceFile,
  decodeVoiceFile,
  VOICE_FILE_TOO_LARGE_MESSAGE,
} from '../utils/decodeVoiceFile';
import { existingFiles, fileSizes } from '../__mocks__/expo-file-system';
import { VOICE_FILE_MAX_BYTES } from '../constants/read-aloud';

const buffer = (channels: number, seconds: number, rate: number) => ({
  numberOfChannels: channels,
  sampleRate: rate,
  getChannelData: (index: number) =>
    new Float32Array(Math.round(seconds * rate)).fill(index === 0 ? 0.2 : 0.6),
});

describe('decodeVoiceFile', () => {
  it('asks the decoder for 24 kHz and downmixes the channels', async () => {
    (decodeAudioData as jest.Mock).mockResolvedValue(buffer(2, 4, 24_000));
    const clip = await decodeVoiceFile('file:///cache/voice.m4a');

    expect(decodeAudioData).toHaveBeenCalledWith(
      'file:///cache/voice.m4a',
      24_000
    );
    expect(clip).toHaveLength(96_000);
    expect(clip[10]).toBeCloseTo(0.4, 5);
  });

  it('resamples when the decoder ignored the requested rate', async () => {
    (decodeAudioData as jest.Mock).mockResolvedValue(buffer(1, 4, 44_100));
    expect(await decodeVoiceFile('file:///cache/voice.mp3')).toHaveLength(
      96_000
    );
  });

  it('trims a long file to twenty seconds', async () => {
    (decodeAudioData as jest.Mock).mockResolvedValue(buffer(1, 90, 24_000));
    expect(await decodeVoiceFile('file:///cache/long.wav')).toHaveLength(
      480_000
    );
  });

  it('rejects a file shorter than one second', async () => {
    (decodeAudioData as jest.Mock).mockResolvedValue(buffer(1, 0.4, 24_000));
    await expect(decodeVoiceFile('file:///cache/blip.wav')).rejects.toThrow(
      'at least 1 second'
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
    expect(await decodeVoiceFile('file:///cache/edge.wav')).toHaveLength(
      48_000
    );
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
