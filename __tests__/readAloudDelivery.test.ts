import {
  deliveryModeFor,
  modeForFactor,
  readAloudConfigKey,
  representativeFactor,
  speedVerdictFor,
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
