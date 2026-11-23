import {
  classifySpeed,
  deliveryModeFor,
  isUsableFactor,
  modeForFactor,
  modeForOpenerFactor,
  readAloudConfigKey,
  recordedSpeedClass,
  representativeFactor,
  smoothedFactor,
  speedVerdictFor,
  type SpeedClass,
  synthesisFraction,
} from '../utils/readAloudDelivery';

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

describe('delivery mode', () => {
  it('streams up to the threshold and prepares above it', () => {
    expect(modeForFactor(0.8)).toBe('streaming');
    expect(modeForFactor(0.81)).toBe('prepared');
  });

  it('gives the opener, which carries the warm-up, a higher threshold', () => {
    expect(modeForOpenerFactor(0.9)).toBe('streaming');
    expect(modeForOpenerFactor(1)).toBe('streaming');
    expect(modeForOpenerFactor(1.01)).toBe('prepared');
  });

  it.each([
    [0, true],
    [0.8, true],
    [-0.1, false],
    [Number.NaN, false],
    [Number.POSITIVE_INFINITY, false],
  ])('judges the factor %p usable: %p', (factor, usable) => {
    expect(isUsableFactor(factor)).toBe(usable);
  });

  it('stays undecided without a stored factor', () => {
    expect(deliveryModeFor(undefined)).toBe('undecided');
    expect(deliveryModeFor(2)).toBe('prepared');
    expect(deliveryModeFor(0.3)).toBe('streaming');
  });
});

describe('representativeFactor', () => {
  it('is null without chunks', () => {
    expect(representativeFactor([])).toBeNull();
  });

  it('uses the only chunk there is', () => {
    expect(representativeFactor([3])).toBe(3);
  });

  it('ignores the first chunk and takes the median of the rest', () => {
    expect(representativeFactor([9, 0.5, 0.1, 0.3])).toBe(0.3);
    expect(representativeFactor([9, 0.2, 0.4])).toBeCloseTo(0.3, 10);
  });
});

describe('readAloudConfigKey', () => {
  it('uses the engine on Android and a single key on iOS', () => {
    expect(readAloudConfigKey('android', 'gpu', 'fast')).toBe('gpu:fast');
    expect(readAloudConfigKey('ios', 'gpu', 'fast')).toBe('ios:fast');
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

describe('speed verdict and delivery mode with a recorded class', () => {
  it('keeps a slow phone slow until it is clearly fast', () => {
    expect(speedVerdictFor(0.75, 'slow')).toBe('slow');
    expect(deliveryModeFor(0.75, 'slow')).toBe('prepared');
    expect(speedVerdictFor(0.65, 'slow')).toBe('good');
    expect(deliveryModeFor(0.65, 'slow')).toBe('streaming');
  });

  it('keeps a good phone streaming until it is clearly slow', () => {
    expect(deliveryModeFor(0.85, 'good')).toBe('streaming');
    expect(deliveryModeFor(0.95, 'good')).toBe('prepared');
  });
});
