import { effectiveReadAloudQuality } from '../utils/read-aloud/readAloudDelivery';

describe('effectiveReadAloudQuality', () => {
  it('starts at balanced when nothing is measured', () => {
    expect(effectiveReadAloudQuality('ios', 'auto', {})).toBe('balanced');
  });

  it('stays at balanced when balanced keeps up', () => {
    expect(
      effectiveReadAloudQuality('ios', 'auto', { 'ios:balanced': 0.8 })
    ).toBe('balanced');
  });

  it('drops to fast when balanced cannot keep up', () => {
    expect(
      effectiveReadAloudQuality('ios', 'auto', { 'ios:balanced': 0.81 })
    ).toBe('fast');
  });

  it('never picks best by itself', () => {
    expect(
      effectiveReadAloudQuality('ios', 'auto', {
        'ios:balanced': 0.1,
        'ios:best': 0.1,
      })
    ).toBe('balanced');
  });

  it('leaves an explicit choice alone whatever was measured', () => {
    expect(
      effectiveReadAloudQuality('ios', 'best', { 'ios:balanced': 3 })
    ).toBe('best');
  });

  it('reads the CPU factor on Android and ignores any other engine', () => {
    const factors = { 'cpu:balanced': 2, 'gpu:balanced': 0.3 };
    expect(effectiveReadAloudQuality('android', 'auto', factors)).toBe('fast');
    expect(
      effectiveReadAloudQuality('android', 'auto', { 'gpu:balanced': 3 })
    ).toBe('balanced');
  });
});
