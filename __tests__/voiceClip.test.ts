import {
  clipSeconds,
  downmixToMono,
  prepareVoiceClip,
  resampleLinear,
  trimSilence,
  VOICE_CLIP_EMPTY_MESSAGE,
  VOICE_CLIP_SILENT_MESSAGE,
  VOICE_CLIP_TOO_SHORT_MESSAGE,
} from '../utils/voiceClip';

const tone = (seconds: number, rate: number, value = 0.5) =>
  new Float32Array(Math.round(seconds * rate)).fill(value);

const RATE = 24_000;
const PADDING_SECONDS = 0.15;

const joined = (...parts: Float32Array[]) => {
  const all = new Float32Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    all.set(part, offset);
    offset += part.length;
  }
  return all;
};

describe('trimSilence', () => {
  it('cuts silence at both ends and keeps a little padding around the speech', () => {
    const clip = joined(tone(2, RATE, 0), tone(3, RATE, 0.3), tone(1, RATE, 0));
    expect(clipSeconds(trimSilence(clip))).toBeCloseTo(
      3 + 2 * PADDING_SECONDS,
      2
    );
  });

  it('treats a background hum far below the voice as silence', () => {
    const clip = joined(
      tone(1, RATE, 0.01),
      tone(3, RATE, 0.3),
      tone(1, RATE, 0.01)
    );
    expect(clipSeconds(trimSilence(clip))).toBeCloseTo(
      3 + 2 * PADDING_SECONDS,
      2
    );
  });

  it('does not start the clip at a click before the speech', () => {
    const clip = joined(
      tone(0.02, RATE, 0.9),
      tone(1, RATE, 0),
      tone(3, RATE, 0.3)
    );
    expect(clipSeconds(trimSilence(clip))).toBeCloseTo(3 + PADDING_SECONDS, 2);
  });

  it('leaves a clip with no clear speech as it is', () => {
    const clip = tone(3, RATE, 0.001);
    expect(trimSilence(clip)).toBe(clip);
  });
});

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
  it('trims the silence before keeping the first 20 seconds', () => {
    const clip = prepareVoiceClip({
      channels: [joined(tone(5, RATE, 0), tone(25, RATE, 0.3))],
      sampleRate: RATE,
    });
    expect(clipSeconds(clip)).toBe(20);
    expect(clip[Math.round(PADDING_SECONDS * RATE)]).toBeCloseTo(0.3, 5);
  });

  it('measures the length after trimming the silence', () => {
    expect(() =>
      prepareVoiceClip({
        channels: [joined(tone(3, RATE, 0), tone(0.5, RATE, 0.3))],
        sampleRate: RATE,
      })
    ).toThrow(VOICE_CLIP_TOO_SHORT_MESSAGE);
  });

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
