import {
  areBothEnginesUnusable,
  effectiveReadAloudEngine,
  effectiveReadAloudQuality,
  isUntriedAlternative,
  type ReadAloudSelectionInput,
} from '../utils/readAloudDelivery';

const android = (
  overrides: Partial<ReadAloudSelectionInput> = {}
): ReadAloudSelectionInput => ({
  os: 'android',
  engine: 'auto',
  quality: 'auto',
  factors: {},
  primary: 'cpu',
  ...overrides,
});

describe('effectiveReadAloudQuality', () => {
  it('starts at balanced when nothing is measured', () => {
    expect(effectiveReadAloudQuality('ios', 'auto', 'auto', {})).toBe(
      'balanced'
    );
  });

  it('stays at balanced when balanced keeps up', () => {
    expect(
      effectiveReadAloudQuality('ios', 'auto', 'auto', { 'ios:balanced': 0.8 })
    ).toBe('balanced');
  });

  it('drops to fast when balanced cannot keep up', () => {
    expect(
      effectiveReadAloudQuality('ios', 'auto', 'auto', { 'ios:balanced': 0.81 })
    ).toBe('fast');
  });

  it('never picks best by itself', () => {
    expect(
      effectiveReadAloudQuality('ios', 'auto', 'auto', {
        'ios:balanced': 0.1,
        'ios:best': 0.1,
      })
    ).toBe('balanced');
  });

  it('leaves an explicit choice alone whatever was measured', () => {
    expect(
      effectiveReadAloudQuality('ios', 'auto', 'best', { 'ios:balanced': 3 })
    ).toBe('best');
  });

  it('reads the factor of the engine it is asked about on Android', () => {
    const factors = { 'cpu:balanced': 2, 'gpu:balanced': 0.3 };
    expect(effectiveReadAloudQuality('android', 'cpu', 'auto', factors)).toBe(
      'fast'
    );
    expect(effectiveReadAloudQuality('android', 'gpu', 'auto', factors)).toBe(
      'balanced'
    );
  });
});

describe('effectiveReadAloudEngine', () => {
  it('is always the default on iOS', () => {
    expect(
      effectiveReadAloudEngine(
        android({ os: 'ios', factors: { 'ios:fast': 3, 'ios:balanced': 3 } })
      )
    ).toBe('auto');
  });

  it('keeps an explicit choice whatever was measured', () => {
    const factors = { 'cpu:balanced': 3, 'cpu:fast': 3 };
    expect(effectiveReadAloudEngine(android({ engine: 'cpu', factors }))).toBe(
      'cpu'
    );
    expect(effectiveReadAloudEngine(android({ engine: 'gpu', factors }))).toBe(
      'gpu'
    );
  });

  it('stays on the library default when it matches neither engine', () => {
    expect(
      effectiveReadAloudEngine(
        android({ primary: null, factors: { 'auto:fast': 3 } })
      )
    ).toBe('auto');
  });

  it('uses the primary when nothing is measured', () => {
    expect(effectiveReadAloudEngine(android())).toBe('cpu');
  });

  it('uses the primary while balanced keeps up', () => {
    expect(
      effectiveReadAloudEngine(android({ factors: { 'cpu:balanced': 0.5 } }))
    ).toBe('cpu');
  });

  it('keeps the primary while fast has not been measured yet', () => {
    expect(
      effectiveReadAloudEngine(android({ factors: { 'cpu:balanced': 2 } }))
    ).toBe('cpu');
  });

  it('tries the alternative when fast is still too slow on the primary', () => {
    const factors = { 'cpu:balanced': 2, 'cpu:fast': 2 };
    expect(effectiveReadAloudEngine(android({ factors }))).toBe('gpu');
    expect(isUntriedAlternative(android({ factors }), 'gpu')).toBe(true);
  });

  it.each([0.9, 1, 1.3, 1.5])(
    'never tries the alternative while the primary is merely slow at %p',
    (fast) => {
      const factors = { 'cpu:balanced': 2, 'cpu:fast': fast };
      expect(effectiveReadAloudEngine(android({ factors }))).toBe('cpu');
    }
  );

  it('tries the alternative only once the primary is too slow, by its recorded class', () => {
    const factors = { 'cpu:balanced': 2, 'cpu:fast': 1.6 };
    const speedClasses = {
      'cpu:fast': { factor: 1.6, speedClass: 'slow' as const },
    };
    expect(effectiveReadAloudEngine(android({ factors, speedClasses }))).toBe(
      'cpu'
    );
    expect(effectiveReadAloudEngine(android({ factors }))).toBe('gpu');
  });

  it('tries the alternative under an explicit quality that is too slow', () => {
    expect(
      effectiveReadAloudEngine(
        android({ quality: 'best', factors: { 'cpu:best': 2 } })
      )
    ).toBe('gpu');
  });

  it('does not try the alternative when the primary is fast enough', () => {
    expect(
      effectiveReadAloudEngine(
        android({ factors: { 'cpu:balanced': 2, 'cpu:fast': 0.8 } })
      )
    ).toBe('cpu');
  });

  it('stays on the primary when the alternative cannot be downloaded', () => {
    expect(
      effectiveReadAloudEngine(
        android({
          factors: { 'cpu:balanced': 2, 'cpu:fast': 2 },
          alternativeBlocked: true,
        })
      )
    ).toBe('cpu');
  });

  it.each([
    ['faster', 0.5, 'gpu'],
    ['slower', 1.9, 'cpu'],
    ['equal', 1.2, 'cpu'],
  ])('with the alternative %s than the primary uses %s', (_n, gpu, engine) => {
    const factors = {
      'cpu:balanced': 2,
      'cpu:fast': 1.2,
      'gpu:balanced': gpu,
      'gpu:fast': gpu,
    };
    const input = android({ factors });
    expect(effectiveReadAloudEngine(input)).toBe(engine);
    expect(isUntriedAlternative(input, 'gpu')).toBe(false);
  });

  it('counts a measurement at any quality as the alternative having been tried', () => {
    const factors = {
      'cpu:balanced': 2,
      'cpu:fast': 1.2,
      'gpu:balanced': 1.6,
    };
    const input = android({ factors });
    expect(isUntriedAlternative(input, 'gpu')).toBe(false);
    expect(effectiveReadAloudEngine(input)).toBe('cpu');
  });

  it('treats the other engine as the alternative when the primary is gpu', () => {
    expect(
      effectiveReadAloudEngine(
        android({
          primary: 'gpu',
          factors: { 'gpu:balanced': 2, 'gpu:fast': 2 },
        })
      )
    ).toBe('cpu');
  });
});

describe('unusable engines', () => {
  const factors = { 'cpu:balanced': 0.3 };

  it('skips an alternative that failed', () => {
    expect(
      effectiveReadAloudEngine(
        android({
          factors: { 'cpu:balanced': 2, 'cpu:fast': 2 },
          failed: ['gpu'],
        })
      )
    ).toBe('cpu');
  });

  it('moves to the alternative when the primary failed', () => {
    expect(
      effectiveReadAloudEngine(android({ factors, failed: ['cpu'] }))
    ).toBe('gpu');
  });

  it('falls back to the primary when both failed', () => {
    const input = android({ failed: ['cpu', 'gpu'] });
    expect(effectiveReadAloudEngine(input)).toBe('cpu');
    expect(areBothEnginesUnusable(input)).toBe(true);
  });

  it('is not unusable with an explicit engine or one failure', () => {
    expect(
      areBothEnginesUnusable(android({ engine: 'cpu', failed: ['cpu', 'gpu'] }))
    ).toBe(false);
    expect(areBothEnginesUnusable(android({ failed: ['gpu'] }))).toBe(false);
  });

  it('ignores failures on an explicit choice', () => {
    expect(
      effectiveReadAloudEngine(android({ engine: 'gpu', failed: ['gpu'] }))
    ).toBe('gpu');
  });
});
