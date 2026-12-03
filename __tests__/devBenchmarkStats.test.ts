import { createHash } from 'crypto';
import { sha256Hex } from '../utils/devBenchmark/sha256';
import {
  normalizedAccuracy,
  wilsonInterval,
} from '../utils/devBenchmark/stats';

describe('sha256Hex', () => {
  it.each([
    '',
    'abc',
    'zażółć gęślą jaźń',
    'हिन्दी اردو 😀',
    'x'.repeat(55),
    'x'.repeat(56),
    'x'.repeat(64),
    'x'.repeat(1000),
  ])('matches node crypto for %s', (text) => {
    expect(sha256Hex(text)).toBe(
      createHash('sha256').update(text, 'utf8').digest('hex')
    );
  });
});

describe('wilson interval', () => {
  it('is wide for few items and brackets the observed share', () => {
    const interval = wilsonInterval(12, 16)!;
    expect(interval.low).toBeCloseTo(50.5, 0);
    expect(interval.high).toBeCloseTo(89.8, 0);
  });

  it('has no interval without items', () => {
    expect(wilsonInterval(0, 0)).toBeNull();
  });
});

describe('normalizedAccuracy', () => {
  it('maps chance to zero and perfect to 100', () => {
    expect(normalizedAccuracy(25, 0.25)).toBe(0);
    expect(normalizedAccuracy(100, 0.25)).toBe(100);
    expect(normalizedAccuracy(62.5, 0.25)).toBe(50);
  });

  it('clips below chance at zero', () => {
    expect(normalizedAccuracy(10, 0.25)).toBe(0);
  });

  it('leaves suites without a chance level unchanged', () => {
    expect(normalizedAccuracy(40, 0)).toBe(40);
  });
});

describe('suite stamps', () => {
  it('stamps every standard suite with a version and a stable digest', () => {
    const {
      standardSuiteStamps,
    } = require('../utils/devBenchmark/standard/stamps');
    const stamps = standardSuiteStamps();
    expect(stamps.map((stamp: { id: string }) => stamp.id)).toContain('gsm8k');
    for (const stamp of stamps) {
      expect(stamp.version).toBe(1);
      expect(stamp.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(stamp.items).toBeGreaterThan(0);
    }
    expect(
      new Set(stamps.map((stamp: { sha256: string }) => stamp.sha256)).size
    ).toBe(stamps.length);
  });
});
