import {
  chatContextSizeFor,
  contextSizeOptionsFor,
  effectiveContextSize,
  type ChatContextEnvironment,
  type ContextSizeDevice,
} from '../utils/contextSizeOptions';
import type { Model } from '../database/modelRepository';

const lfm3: Model = {
  id: 11,
  modelName: 'LFM 3 - 1.7B',
  source: 'remote',
  isDownloaded: true,
  modelPath: '/models/lfm3.pte',
  tokenizerPath: '/models/tokenizer.json',
  tokenizerConfigPath: '/models/tokenizer_config.json',
  thinking: true,
};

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

    it('lets High be picked but shows its real 4k and says it equals Medium', () => {
      expect(optionFor(phone, 'high')).toMatchObject({
        disabled: false,
        size: '4k',
        note: 'Same as Medium on this phone',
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

  it.each(['medium', 'high'] as const)('keeps %s from 6 GB up', (level) => {
    expect(effectiveContextSize(level, 6)).toBe(level);
  });

  it.each(['low', 'auto'] as const)('keeps %s anywhere', (level) => {
    expect(effectiveContextSize(level, 3)).toBe(level);
  });
});

describe('chatContextSizeFor', () => {
  const chat = (
    overrides: Partial<ChatContextEnvironment>
  ): ChatContextEnvironment => ({
    chosen: 'high',
    deviceRamGB: 12,
    model: lfm3,
    modelCapacityTokens: 8192,
    modelFitsDevice: true,
    thinking: false,
    ...overrides,
  });

  it('names the level alone when the model reaches it', () => {
    expect(chatContextSizeFor(chat({}))).toEqual({ label: 'High', note: null });
  });

  it.each([
    ['high', 2048, 'High · 2k', 'This model uses up to 2k.'],
    ['medium', 2048, 'Medium · 2k', 'This model uses up to 2k.'],
    ['high', 4096, 'High · 4k', 'This model uses up to 4k.'],
  ] as const)(
    'names what a %s chat really uses with a %i token model',
    (chosen, modelCapacityTokens, label, note) => {
      expect(chatContextSizeFor(chat({ chosen, modelCapacityTokens }))).toEqual(
        { label, note }
      );
    }
  );

  it('names the level alone while the model has never reported its limit', () => {
    expect(
      chatContextSizeFor(chat({ modelCapacityTokens: undefined }))
    ).toEqual({ label: 'High', note: null });
  });

  it('Think is named as the reason for 2k', () => {
    expect(chatContextSizeFor(chat({ thinking: true }))).toEqual({
      label: 'High · 2k',
      note: 'Think uses 2k.',
    });
  });

  it('names Think even before the model has reported its limit', () => {
    expect(
      chatContextSizeFor(
        chat({ thinking: true, modelCapacityTokens: undefined })
      )
    ).toEqual({ label: 'High · 2k', note: 'Think uses 2k.' });
  });

  it('keeps Auto free of a number when Think is on', () => {
    expect(
      chatContextSizeFor(chat({ chosen: 'auto', thinking: true }))
    ).toEqual({ label: 'Auto', note: 'Think uses 2k.' });
  });

  it('ignores Think for a model that cannot think', () => {
    expect(
      chatContextSizeFor(
        chat({ thinking: true, model: { ...lfm3, thinking: false } })
      )
    ).toEqual({ label: 'High', note: null });
  });

  it('says nothing for Low, which every model reaches', () => {
    expect(
      chatContextSizeFor(
        chat({ chosen: 'low', thinking: true, modelCapacityTokens: 2048 })
      )
    ).toEqual({ label: 'Low', note: null });
  });

  it('names the level alone without a model in the chat', () => {
    expect(chatContextSizeFor(chat({ model: null }))).toEqual({
      label: 'High',
      note: null,
    });
  });

  it('shows a stored High as Auto on a phone that cannot honour it', () => {
    expect(
      chatContextSizeFor(chat({ deviceRamGB: 4, modelCapacityTokens: 2048 }))
    ).toEqual({ label: 'Auto', note: null });
  });
});
