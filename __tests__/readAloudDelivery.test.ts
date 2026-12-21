import {
  classifySpeed,
  bufferSecondsNeededToStart,
  canStartPlayback,
  expectedChunkFactor,
  isUsableFactor,
  remainingChunkSeconds,
  readAloudConfigKey,
  recordedSpeedClass,
  representativeFactor,
  smoothedFactor,
  speedVerdictFor,
  type SpeedClass,
  synthesisFraction,
} from '../utils/read-aloud/readAloudDelivery';
import { REVERB_MAX_CHUNK_SECONDS } from '../constants/read-aloud';

describe('speedVerdictFor', () => {
  it.each([
    [undefined, 'unknown'],
    [0, 'good'],
    [0.8, 'good'],
    [0.81, 'slow'],
    [1.5, 'slow'],
    [1.51, 'too-slow'],
    [4, 'too-slow'],
  ] as const)('judges a factor of %s as %s', (factor, verdict) => {
    expect(speedVerdictFor(factor)).toBe(verdict);
  });
});

describe('usable factors', () => {
  it.each([
    [0, true],
    [0.8, true],
    [-0.1, false],
    [Number.NaN, false],
    [Number.POSITIVE_INFINITY, false],
  ])('judges the factor %p usable: %p', (factor, usable) => {
    expect(isUsableFactor(factor)).toBe(usable);
  });
});

describe('representativeFactor', () => {
  it('is null without chunks', () => {
    expect(representativeFactor([])).toBeNull();
  });

  it('knows nothing from the warm-up chunk alone', () => {
    expect(representativeFactor([3])).toBeNull();
  });

  it('ignores the first chunk and takes the median of the rest', () => {
    expect(representativeFactor([9, 0.5, 0.1, 0.3])).toBe(0.3);
    expect(representativeFactor([9, 0.2, 0.4])).toBeCloseTo(0.3, 10);
  });
});

describe('readAloudConfigKey', () => {
  it('keys Android readings under the CPU engine and iOS under its own', () => {
    expect(readAloudConfigKey('android', 'fast')).toBe('cpu:fast');
    expect(readAloudConfigKey('ios', 'fast')).toBe('ios:fast');
  });
});

describe('synthesisFraction', () => {
  const LENGTHS = [20, 80];

  it('counts the opener by its characters', () => {
    expect(synthesisFraction(LENGTHS, 0, 0, 1)).toBeCloseTo(0.2, 10);
  });

  it('grows through the chunks of the remainder and ends at 1', () => {
    expect(synthesisFraction(LENGTHS, 1, 0, 2)).toBeCloseTo(0.6, 10);
    expect(synthesisFraction(LENGTHS, 1, 1, 2)).toBe(1);
  });

  it('is zero for an empty text', () => {
    expect(synthesisFraction([0], 0, 0, 1)).toBe(0);
  });
});

describe('smoothedFactor', () => {
  it('stores the first measurement as it is', () => {
    expect(smoothedFactor(undefined, 0.85)).toBe(0.85);
  });

  it('weighs the previous value and the new reading equally', () => {
    expect(smoothedFactor(0.8, 1)).toBeCloseTo(0.9, 10);
    expect(smoothedFactor(2, 0.4)).toBeCloseTo(1.2, 10);
  });
});

describe('classifySpeed', () => {
  it.each([
    [0.8, 'good'],
    [0.81, 'slow'],
    [1.5, 'slow'],
    [1.51, 'too-slow'],
  ] as const)('uses the plain thresholds without a class: %s is %s', (f, c) => {
    expect(classifySpeed(f, undefined)).toBe(c);
  });

  it.each([
    ['good', 0.9, 'good'],
    ['good', 0.91, 'slow'],
    ['good', 1.65, 'slow'],
    ['good', 1.66, 'too-slow'],
    ['slow', 0.7, 'slow'],
    ['slow', 0.69, 'good'],
    ['slow', 1.65, 'slow'],
    ['slow', 1.66, 'too-slow'],
    ['too-slow', 1.35, 'too-slow'],
    ['too-slow', 1.34, 'slow'],
    ['too-slow', 0.69, 'good'],
    ['too-slow', 0.7, 'slow'],
  ] as const)('after %s a factor of %s is %s', (previous, factor, expected) => {
    expect(classifySpeed(factor, previous)).toBe(expected);
  });

  const classesOf = (readings: number[]): SpeedClass[] => {
    const classes: SpeedClass[] = [];
    let factor: number | undefined;
    let speedClass: SpeedClass | undefined;
    for (const reading of readings) {
      factor = smoothedFactor(factor, reading);
      speedClass = classifySpeed(factor, speedClass);
      classes.push(speedClass);
    }
    return classes;
  };

  it('does not flip between readings of a phone sitting on the threshold', () => {
    expect(classesOf([0.85, 0.78, 0.86, 0.79, 0.85, 0.78])).toEqual([
      'slow',
      'slow',
      'slow',
      'slow',
      'slow',
      'slow',
    ]);
    expect(classesOf([0.78, 0.86, 0.79, 0.85])).toEqual([
      'good',
      'good',
      'good',
      'good',
    ]);
  });

  it('flips after a genuine change', () => {
    expect(classesOf([0.85, 0.4, 0.4])).toEqual(['slow', 'good', 'good']);
    expect(classesOf([0.5, 2, 2, 2])).toEqual([
      'good',
      'slow',
      'slow',
      'too-slow',
    ]);
  });
});

describe('recordedSpeedClass', () => {
  const factors = { 'ios:balanced': 0.85 };

  it('gives the class recorded for the stored factor', () => {
    expect(
      recordedSpeedClass(
        factors,
        { 'ios:balanced': { factor: 0.85, speedClass: 'slow' } },
        'ios:balanced'
      )
    ).toBe('slow');
  });

  it('ignores a class recorded for another factor', () => {
    expect(
      recordedSpeedClass(
        factors,
        { 'ios:balanced': { factor: 0.5, speedClass: 'good' } },
        'ios:balanced'
      )
    ).toBeUndefined();
  });

  it('has none without a record', () => {
    expect(recordedSpeedClass(factors, {}, 'ios:balanced')).toBeUndefined();
  });
});

describe('speed verdict with a recorded class', () => {
  it('keeps a slow phone slow until it is clearly fast', () => {
    expect(speedVerdictFor(0.75, 'slow')).toBe('slow');
    expect(speedVerdictFor(0.65, 'slow')).toBe('good');
  });

  it('keeps a good phone good until it is clearly slow', () => {
    expect(speedVerdictFor(0.85, 'good')).toBe('good');
    expect(speedVerdictFor(0.95, 'good')).toBe('slow');
  });
});

describe('expectedChunkFactor', () => {
  it('takes the higher of the stored factor and the later chunks of this reading', () => {
    expect(expectedChunkFactor(0.4, [2, 0.9, 1])).toBeCloseTo(0.95, 10);
    expect(expectedChunkFactor(1.2, [2, 0.9, 1])).toBe(1.2);
  });

  it('ignores the cold first chunk once there are more', () => {
    expect(expectedChunkFactor(undefined, [5, 0.5])).toBe(0.5);
  });

  it('uses the stored factor alone while only the opener exists', () => {
    expect(expectedChunkFactor(0.3, [5])).toBe(0.3);
  });

  it('falls back to the opener itself when nothing else is known', () => {
    expect(expectedChunkFactor(undefined, [1.4])).toBe(1.4);
  });

  it('knows nothing without a measurement', () => {
    expect(expectedChunkFactor(undefined, [])).toBeNull();
  });
});

describe('canStartPlayback', () => {
  const CHUNKS = [5, 15, 15, 5];
  const startsAfter = (factor: number, chunks = CHUNKS) => {
    for (let produced = 1; produced <= chunks.length; produced += 1) {
      const buffered = chunks.slice(0, produced).reduce((a, b) => a + b, 0);
      if (
        canStartPlayback({
          bufferedSeconds: buffered,
          remainingSeconds: chunks.slice(produced),
          factor,
        })
      ) {
        return produced;
      }
    }
    return chunks.length;
  };

  it.each([
    [0.25, 1],
    [0.6, 2],
    [0.9, 2],
    [1, 2],
    [1.3, 3],
    [2, 3],
  ])('at a factor of %p starts once %p chunks are in', (factor, produced) => {
    expect(startsAfter(factor)).toBe(produced);
  });

  it('starts at once when nothing remains', () => {
    expect(
      canStartPlayback({ bufferedSeconds: 3, remainingSeconds: [], factor: 9 })
    ).toBe(true);
  });

  it('starts after a single chunk text immediately', () => {
    expect(startsAfter(3, [8])).toBe(1);
  });

  it('never starts before a chunk that would arrive late', () => {
    expect(
      canStartPlayback({
        bufferedSeconds: 5,
        remainingSeconds: [15],
        factor: 0.9,
      })
    ).toBe(false);
    expect(
      canStartPlayback({
        bufferedSeconds: 5,
        remainingSeconds: [15],
        factor: 0.25,
      })
    ).toBe(true);
  });

  it('re-evaluates when a chunk is longer than its estimate', () => {
    const estimated = {
      bufferedSeconds: 10,
      remainingSeconds: [10],
      factor: 0.8,
    };
    expect(canStartPlayback(estimated)).toBe(true);
    expect(canStartPlayback({ ...estimated, remainingSeconds: [14] })).toBe(
      false
    );
  });

  it('starts earlier when a chunk is shorter than its estimate', () => {
    const estimated = {
      bufferedSeconds: 5,
      remainingSeconds: [15],
      factor: 0.9,
    };
    expect(canStartPlayback(estimated)).toBe(false);
    expect(canStartPlayback({ ...estimated, remainingSeconds: [4] })).toBe(
      true
    );
  });
});

describe('bufferSecondsNeededToStart', () => {
  it('is what is buffered when playback may start now', () => {
    expect(
      bufferSecondsNeededToStart({
        bufferedSeconds: 5,
        remainingSeconds: [15],
        factor: 0.2,
      })
    ).toBe(5);
  });

  it('is the audio up to the chunk after which it may start', () => {
    expect(
      bufferSecondsNeededToStart({
        bufferedSeconds: 5,
        remainingSeconds: [15, 15, 5],
        factor: 0.9,
      })
    ).toBe(20);
  });

  it('is everything when it never may start earlier', () => {
    expect(
      bufferSecondsNeededToStart({
        bufferedSeconds: 5,
        remainingSeconds: [15, 15, 15],
        factor: 4,
      })
    ).toBe(50);
  });
});

describe('remainingChunkSeconds', () => {
  const ESTIMATES = [[5], [15, 15, 5]];

  it('lists the chunks after the one that arrived, across the segments', () => {
    expect(
      remainingChunkSeconds(
        ESTIMATES,
        { segmentIndex: 0, chunkIndex: 0, totalChunks: 1 },
        5
      )
    ).toEqual([15, 15, 5]);
    expect(
      remainingChunkSeconds(
        ESTIMATES,
        { segmentIndex: 1, chunkIndex: 1, totalChunks: 3 },
        30
      )
    ).toEqual([5]);
  });

  it('is empty after the last chunk', () => {
    expect(
      remainingChunkSeconds(
        ESTIMATES,
        { segmentIndex: 1, chunkIndex: 2, totalChunks: 3 },
        35
      )
    ).toEqual([]);
  });

  it('spreads what is left of the segment when the chunk count differs from the estimate', () => {
    expect(
      remainingChunkSeconds(
        ESTIMATES,
        { segmentIndex: 1, chunkIndex: 0, totalChunks: 2 },
        10
      )
    ).toEqual([25]);
  });

  it('spreads the average produced chunk when the estimate is used up', () => {
    expect(
      remainingChunkSeconds(
        [[4]],
        { segmentIndex: 0, chunkIndex: 0, totalChunks: 3 },
        6
      )
    ).toEqual([6, 6]);
  });
});

describe('the longest chunk of speech', () => {
  const MEASURED_S20_FE_FACTOR = 0.67;
  const OPENER_SECONDS = 5;
  const REST_CHUNKS = 6;

  it('lets a phone reading at two thirds of real time start right after a five-second opener', () => {
    expect(
      canStartPlayback({
        bufferedSeconds: OPENER_SECONDS,
        remainingSeconds: new Array<number>(REST_CHUNKS).fill(
          REVERB_MAX_CHUNK_SECONDS
        ),
        factor: MEASURED_S20_FE_FACTOR,
      })
    ).toBe(true);
  });
});
