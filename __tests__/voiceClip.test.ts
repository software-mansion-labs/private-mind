import {
  clipSeconds,
  downmixToMono,
  prepareFileClip,
  prepareRecordedClip,
  resampleLinear,
} from '../utils/read-aloud/custom-voice/voiceClip';
import {
  VOICE_CLIP_EMPTY_MESSAGE,
  VOICE_CLIP_SILENT_MESSAGE,
  VOICE_FILE_TOO_LITTLE_SPEECH_MESSAGE,
  VOICE_FILE_TOO_LONG_MESSAGE,
  VOICE_RECORDING_CUT_MESSAGE,
  VOICE_RECORDING_TOO_LITTLE_SPEECH_MESSAGE,
} from '../constants/copy/custom-voice';

const RATE = 24_000;
const PADDING_SECONDS = 0.15;
const SPEECH = 0.3;

const tone = (seconds: number, rate: number, value = 0.5) =>
  new Float32Array(Math.round(seconds * rate)).fill(value);
const silence = (seconds: number, rate = RATE) => tone(seconds, rate, 0);
const speech = (seconds: number, rate = RATE) => tone(seconds, rate, SPEECH);

const joined = (...parts: Float32Array[]) => {
  const all = new Float32Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    all.set(part, offset);
    offset += part.length;
  }
  return all;
};

const audio = (...parts: Float32Array[]) => ({
  channels: [joined(...parts)],
  sampleRate: RATE,
});

const spoken = (seconds: number, rate = RATE) =>
  joined(silence(0.5, rate), tone(seconds, rate, SPEECH), silence(0.5, rate));

const phrases = (count: number, seconds: number, pause: number) =>
  Array.from({ length: count }, () => [speech(seconds), silence(pause)]).flat();

const endsInSilence = (clip: Float32Array) =>
  clip[0] === 0 && clip[clip.length - 1] === 0;

const bothPreparations = [
  [
    'a recording',
    prepareRecordedClip,
    VOICE_RECORDING_TOO_LITTLE_SPEECH_MESSAGE,
  ],
  ['a file', prepareFileClip, VOICE_FILE_TOO_LITTLE_SPEECH_MESSAGE],
] as const;

describe.each(bothPreparations)(
  'trimming %s',
  (_, prepare, tooLittleSpeech) => {
    it('says it heard almost no speech when long silence holds only a short noise', () => {
      expect(() =>
        prepare(audio(silence(9), speech(0.1), silence(10)))
      ).toThrow(tooLittleSpeech);
    });

    it('blames too little speech, not the cut, for a noise touching the edge of silence', () => {
      expect(() => prepare(audio(speech(0.1), silence(19)))).toThrow(
        tooLittleSpeech
      );
    });

    it('cuts silence at both ends and keeps a little padding around the speech', () => {
      const clip = prepare(audio(silence(2), speech(3), silence(1)));
      expect(clipSeconds(clip)).toBeCloseTo(3 + 2 * PADDING_SECONDS, 2);
      expect(endsInSilence(clip)).toBe(true);
    });

    it('treats a background hum far below the voice as silence', () => {
      const clip = prepare(
        audio(tone(1, RATE, 0.01), speech(3), tone(1, RATE, 0.01))
      );
      expect(clipSeconds(clip)).toBeCloseTo(3 + 2 * PADDING_SECONDS, 2);
    });

    it('does not start the clip at a click before the speech', () => {
      const clip = prepare(
        audio(tone(0.02, RATE, 0.9), silence(1), speech(3), silence(1))
      );
      expect(clipSeconds(clip)).toBeCloseTo(3 + 2 * PADDING_SECONDS, 2);
    });

    it('keeps a short dip inside a word as part of the speech', () => {
      const clip = prepare(
        audio(silence(1), speech(2), silence(0.1), speech(2), silence(1))
      );
      expect(clipSeconds(clip)).toBeCloseTo(4.1 + 2 * PADDING_SECONDS, 2);
    });

    it('rejects speech that runs past twenty seconds without a pause', () => {
      expect(() =>
        prepare(audio(silence(1), speech(25), silence(1)))
      ).toThrow();
    });

    it('measures the length after trimming the silence', () => {
      expect(() => prepare(audio(silence(3), speech(0.5), silence(1)))).toThrow(
        tooLittleSpeech
      );
    });

    it('turns stereo 48 kHz audio into mono 24 kHz', () => {
      const clip = prepare({
        channels: [
          joined(
            silence(0.5, 48_000),
            tone(3, 48_000, 0.2),
            silence(0.5, 48_000)
          ),
          joined(
            silence(0.5, 48_000),
            tone(3, 48_000, 0.4),
            silence(0.5, 48_000)
          ),
        ],
        sampleRate: 48_000,
      });
      expect(clip).toHaveLength(Math.round((3 + 2 * PADDING_SECONDS) * RATE));
      expect(clip[Math.round(PADDING_SECONDS * RATE) + 100]).toBeCloseTo(
        0.3,
        5
      );
    });

    it('accepts exactly one second', () => {
      const clip = prepare({ channels: [spoken(0.7)], sampleRate: RATE });
      expect(clipSeconds(clip)).toBe(1);
    });

    it('rejects audio shorter than one second', () => {
      expect(() =>
        prepare({ channels: [spoken(0.6)], sampleRate: RATE })
      ).toThrow(tooLittleSpeech);
    });

    it('measures the length after resampling, not before', () => {
      expect(() =>
        prepare({ channels: [spoken(0.6, 48_000)], sampleRate: 48_000 })
      ).toThrow(tooLittleSpeech);
    });

    it('rejects audio with no samples', () => {
      expect(() => prepare({ channels: [], sampleRate: RATE })).toThrow(
        VOICE_CLIP_EMPTY_MESSAGE
      );
    });

    it('rejects a silent clip', () => {
      expect(() => prepare(audio(silence(3)))).toThrow(
        VOICE_CLIP_SILENT_MESSAGE
      );
    });

    it('rejects a clip that is only faint noise', () => {
      expect(() => prepare(audio(tone(3, RATE, 0.001)))).toThrow(
        VOICE_CLIP_SILENT_MESSAGE
      );
    });

    it('accepts quiet but real speech levels', () => {
      const clip = prepare(audio(silence(1), tone(3, RATE, 0.02), silence(1)));
      expect(clipSeconds(clip)).toBeCloseTo(3 + 2 * PADDING_SECONDS, 2);
    });
  }
);

describe('prepareRecordedClip', () => {
  it('rejects a recording stopped in the middle of a word', () => {
    expect(() => prepareRecordedClip(audio(silence(1), speech(3)))).toThrow(
      VOICE_RECORDING_CUT_MESSAGE
    );
  });

  it('rejects a recording stopped before a pause long enough to cut at', () => {
    expect(() =>
      prepareRecordedClip(audio(silence(1), speech(3), silence(0.1)))
    ).toThrow(VOICE_RECORDING_CUT_MESSAGE);
  });

  it('rejects a recording that starts in the middle of a word', () => {
    expect(() => prepareRecordedClip(audio(speech(3), silence(1)))).toThrow(
      VOICE_RECORDING_CUT_MESSAGE
    );
  });

  it('rejects a recording whose reading does not fit in twenty seconds', () => {
    expect(() =>
      prepareRecordedClip(audio(silence(1), ...phrases(6, 4, 0.5)))
    ).toThrow(VOICE_RECORDING_CUT_MESSAGE);
  });

  it('keeps a reading followed by a long silence', () => {
    const clip = prepareRecordedClip(
      audio(silence(1), speech(10), silence(15))
    );
    expect(clipSeconds(clip)).toBeCloseTo(10 + 2 * PADDING_SECONDS, 2);
  });
});

describe('prepareFileClip', () => {
  it('cuts a file that runs past twenty seconds at the last pause before the limit', () => {
    const clip = prepareFileClip(audio(silence(1), ...phrases(7, 4, 0.5)));
    expect(clipSeconds(clip)).toBeCloseTo(
      4 * 4 + 3 * 0.5 + 2 * PADDING_SECONDS,
      2
    );
    expect(endsInSilence(clip)).toBe(true);
  });

  it('keeps a reading that starts and ends right at the edges of the file', () => {
    const clip = prepareFileClip(audio(speech(4)));
    expect(clipSeconds(clip)).toBeCloseTo(4, 2);
  });

  it('keeps every phrase, the ones touching the edges included, since the sentence check catches a cut word', () => {
    const clip = prepareFileClip(
      audio(speech(2), silence(0.5), speech(3), silence(0.5), speech(2))
    );
    expect(clipSeconds(clip)).toBeCloseTo(8, 2);
  });

  it('keeps a reading with no pause long enough to cut at', () => {
    const clip = prepareFileClip(
      audio(silence(1), speech(2), silence(0.1), speech(2), silence(1))
    );
    expect(clipSeconds(clip)).toBeCloseTo(4.1 + 2 * PADDING_SECONDS, 2);
  });

  it('says the reading is too long when its first phrase alone runs past twenty seconds', () => {
    expect(() =>
      prepareFileClip(audio(silence(1), speech(25), silence(1)))
    ).toThrow(VOICE_FILE_TOO_LONG_MESSAGE);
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
