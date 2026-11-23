import {
  clipSeconds,
  downmixToMono,
  prepareVoiceClip,
  resampleLinear,
  VOICE_CLIP_EMPTY_MESSAGE,
  VOICE_CLIP_SILENT_MESSAGE,
  VOICE_CLIP_TOO_SHORT_MESSAGE,
} from '../utils/voiceClip';

const tone = (seconds: number, rate: number, value = 0.5) =>
  new Float32Array(Math.round(seconds * rate)).fill(value);

describe('downmixToMono', () => {
  it('averages the channels sample by sample', () => {
    const mono = downmixToMono([
      Float32Array.from([1, 0, -1]),
      Float32Array.from([0, 0, 1]),
    ]);
    expect(Array.from(mono)).toEqual([0.5, 0, 0]);
  });

  it('leaves a single channel as it is', () => {
    const channel = Float32Array.from([0.1, 0.2]);
    expect(downmixToMono([channel])).toBe(channel);
  });
});

describe('resampleLinear', () => {
  it('halves the length when going from 48 kHz to 24 kHz', () => {
    const samples = Float32Array.from({ length: 48 }, (_, i) => i);
    const resampled = resampleLinear(samples, 48_000, 24_000);
    expect(resampled).toHaveLength(24);
    expect(resampled[0]).toBe(0);
    expect(resampled[1]).toBe(2);
  });

  it('interpolates between samples when going up', () => {
    const resampled = resampleLinear(Float32Array.from([0, 1]), 12_000, 24_000);
    expect(Array.from(resampled)).toEqual([0, 0.5, 1, 1]);
  });

  it('returns the same samples when the rate already matches', () => {
    const samples = Float32Array.from([1, 2, 3]);
    expect(resampleLinear(samples, 24_000, 24_000)).toBe(samples);
  });
});

describe('prepareVoiceClip', () => {
  it('turns stereo 48 kHz audio into mono 24 kHz', () => {
    const clip = prepareVoiceClip({
      channels: [tone(3, 48_000, 0.2), tone(3, 48_000, 0.4)],
      sampleRate: 48_000,
    });
    expect(clip).toHaveLength(72_000);
    expect(clip[100]).toBeCloseTo(0.3, 5);
  });

  it('keeps only the first 20 seconds', () => {
    const clip = prepareVoiceClip({
      channels: [tone(35, 24_000)],
      sampleRate: 24_000,
    });
    expect(clipSeconds(clip)).toBe(20);
  });

  it('accepts exactly one second', () => {
    const clip = prepareVoiceClip({
      channels: [tone(1, 24_000)],
      sampleRate: 24_000,
    });
    expect(clipSeconds(clip)).toBe(1);
  });

  it('rejects audio shorter than one second', () => {
    expect(() =>
      prepareVoiceClip({ channels: [tone(0.9, 24_000)], sampleRate: 24_000 })
    ).toThrow(VOICE_CLIP_TOO_SHORT_MESSAGE);
  });

  it('measures the length after resampling, not before', () => {
    expect(() =>
      prepareVoiceClip({ channels: [tone(0.9, 48_000)], sampleRate: 48_000 })
    ).toThrow(VOICE_CLIP_TOO_SHORT_MESSAGE);
  });

  it('rejects audio with no samples', () => {
    expect(() =>
      prepareVoiceClip({ channels: [], sampleRate: 24_000 })
    ).toThrow(VOICE_CLIP_EMPTY_MESSAGE);
  });

  it('rejects a silent clip', () => {
    expect(() =>
      prepareVoiceClip({ channels: [tone(3, 24_000, 0)], sampleRate: 24_000 })
    ).toThrow(VOICE_CLIP_SILENT_MESSAGE);
  });

  it('rejects a clip that is only faint noise', () => {
    expect(() =>
      prepareVoiceClip({
        channels: [tone(3, 24_000, 0.001)],
        sampleRate: 24_000,
      })
    ).toThrow(VOICE_CLIP_SILENT_MESSAGE);
  });

  it('accepts quiet but real speech levels', () => {
    expect(
      prepareVoiceClip({
        channels: [tone(3, 24_000, 0.02)],
        sampleRate: 24_000,
      })
    ).toHaveLength(72_000);
  });
});
