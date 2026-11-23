import { decodeAudioData } from 'react-native-audio-api';
import { decodeVoiceFile } from '../utils/decodeVoiceFile';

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
});
