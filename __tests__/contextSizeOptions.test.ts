import {
  contextSizeOptionsFor,
  effectiveContextSize,
  type ContextSizeDevice,
} from '../utils/contextSizeOptions';

const device = (overrides: Partial<ContextSizeDevice>): ContextSizeDevice => ({
  deviceRamGB: 8,
  deviceName: 'Pixel 9',
  ...overrides,
});

type Level = 'low' | 'medium' | 'high' | 'auto';

const optionFor = (overrides: Partial<ContextSizeDevice>, level: Level) => {
  const option = contextSizeOptionsFor(device(overrides)).find(
    (candidate) => candidate.level === level
  );
  if (!option) throw new Error(`no ${level} option`);
  return option;
};

describe('contextSizeOptionsFor', () => {
  it('offers Auto first, then Low, Medium, High', () => {
    expect(contextSizeOptionsFor(device({})).map((o) => o.level)).toEqual([
      'auto',
      'low',
      'medium',
      'high',
    ]);
  });

  it('labels them for the screen', () => {
    expect(contextSizeOptionsFor(device({})).map((o) => o.label)).toEqual([
      'Auto',
      'Low',
      'Medium',
      'High',
    ]);
  });

  describe('a 4 GB phone', () => {
    const phone = { deviceRamGB: 4 };

    it.each(['medium', 'high'] as const)(
      'disables %s, names the device and shows no size',
      (level) => {
        const option = optionFor(phone, level);
        expect(option.disabled).toBe(true);
        expect(option.size).toBeNull();
        expect(option.note).toBe(
          `${option.label} is not available on Pixel 9.`
        );
      }
    );

    it('keeps Low at 2k and Auto selectable', () => {
      expect(optionFor(phone, 'low')).toMatchObject({
        disabled: false,
        size: '2k',
      });
      expect(optionFor(phone, 'auto').disabled).toBe(false);
    });
  });

  describe('a 6 GB phone', () => {
    const phone = { deviceRamGB: 6 };

    it('gives Medium 4k with no note', () => {
      expect(optionFor(phone, 'medium')).toMatchObject({
        disabled: false,
        size: '4k',
        note: null,
      });
    });

    it('disables High, which would give no more than Medium, and names the phone', () => {
      expect(optionFor(phone, 'high')).toMatchObject({
        disabled: true,
        size: null,
        note: 'High is not available on Pixel 9.',
      });
    });
  });

  it.each([8, 12])(
    'gives Low 2k, Medium 4k and High 8k with no notes on a %s GB phone',
    (deviceRamGB) => {
      const options = contextSizeOptionsFor(device({ deviceRamGB }));
      expect(options.map(({ size, note }) => ({ size, note }))).toEqual([
        { size: null, note: null },
        { size: '2k', note: null },
        { size: '4k', note: null },
        { size: '8k', note: null },
      ]);
    }
  );

  it.each([4, 6, 8, 12])(
    'gives Auto no size and no note on a %s GB phone',
    (deviceRamGB) => {
      const auto = optionFor({ deviceRamGB }, 'auto');
      expect(auto.size).toBeNull();
      expect(auto.note).toBeNull();
    }
  );

  it('describes Auto without quoting a size', () => {
    const { description } = optionFor({}, 'auto');
    expect(description).toBe(
      'Picks the size for you. Goes larger only to read an attached document whole, when it fits.'
    );
    expect(description).not.toMatch(/\d/);
  });
});

describe('effectiveContextSize', () => {
  it.each(['medium', 'high'] as const)(
    'shows a stored %s as Auto on a phone that cannot honour it',
    (level) => {
      expect(effectiveContextSize(level, 4)).toBe('auto');
    }
  );

  it('keeps Medium from 6 GB up', () => {
    expect(effectiveContextSize('medium', 6)).toBe('medium');
  });

  it('shows a stored High as Medium on a 6–7 GB phone, where they are the same size', () => {
    expect(effectiveContextSize('high', 6)).toBe('medium');
  });

  it('keeps High from 8 GB up', () => {
    expect(effectiveContextSize('high', 8)).toBe('high');
  });

  it.each(['low', 'auto'] as const)('keeps %s anywhere', (level) => {
    expect(effectiveContextSize(level, 3)).toBe(level);
  });
});
