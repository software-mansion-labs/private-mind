import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import {
  getModelMemoryRequirement,
  isModelCompatible,
  getDeviceMemoryGB,
  getAppMemoryBudgetGB,
  hasMemoryForDictation,
  hasMemoryForWebSearch,
  isMemoryConstrained,
  isHighMemoryDevice,
  isModelCompatibleWithRam,
  incompatibilityLabel,
  requiredDeviceRamGB,
} from '../utils/modelCompatibility';
import { Model } from '../database/modelRepository';
import { getAvailableMemoryBytes } from '../modules/memory-probe';

jest.mock('../modules/memory-probe', () => ({
  getAvailableMemoryBytes: jest.fn(() => null),
}));

const setPlatform = (os: string) => {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
};
const ORIGINAL_OS = Platform.OS;
afterEach(() => setPlatform(ORIGINAL_OS));

const baseModel: Model = {
  id: 1,
  modelName: 'Llama-3.2-1B',
  source: 'remote',
  isDownloaded: false,
  modelPath: '',
  tokenizerPath: '',
  tokenizerConfigPath: '',
};

const mockGetTotalMemorySync = DeviceInfo.getTotalMemorySync as jest.Mock;
const gb = (value: number) => value * 1024 * 1024 * 1024;

beforeEach(() => {
  mockGetTotalMemorySync.mockReturnValue(gb(8));
});

describe('getModelMemoryRequirement', () => {
  it('returns null when the model has no known download size', () => {
    const model = { ...baseModel, modelSize: undefined };
    expect(getModelMemoryRequirement(model)).toBeNull();
  });

  it('derives the requirement from the on-disk size', () => {
    const model = { ...baseModel, modelSize: 2 };
    expect(getModelMemoryRequirement(model)).toBeCloseTo(3.1);
  });

  it('ignores the parameter count when a size is known', () => {
    const twoBillionParams = { ...baseModel, parameters: 2, modelSize: 4 };
    const halfBillionParams = { ...baseModel, parameters: 0.5, modelSize: 4 };
    expect(getModelMemoryRequirement(twoBillionParams)).toBeCloseTo(
      getModelMemoryRequirement(halfBillionParams)!
    );
  });
});

describe('isModelCompatible', () => {
  it('returns true when nothing about the model says how big it is', () => {
    const model = { ...baseModel, modelSize: undefined };
    expect(isModelCompatible(model)).toBe(true);
  });

  it('does not hide every model when the memory figure is unreadable', () => {
    mockGetTotalMemorySync.mockImplementation(() => {
      throw new Error('no such thing');
    });
    expect(isModelCompatible({ ...baseModel, modelSize: 2.5 })).toBe(true);
  });

  it('blocks Gemma 4 VL on a 6GB device', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(5.5));
    const gemma4VL = {
      ...baseModel,
      modelName: 'Gemma 4 VL - 2B',
      modelSize: 4.0,
    };
    expect(isModelCompatible(gemma4VL)).toBe(false);
  });

  it('keeps Gemma 4 VL available on an 8GB device', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(7.5));
    const gemma4VL = {
      ...baseModel,
      modelName: 'Gemma 4 VL - 2B',
      modelSize: 4.0,
    };
    expect(isModelCompatible(gemma4VL)).toBe(true);
  });

  it('lets a declared minimum override a size that would otherwise pass', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(5.5));
    const shrunkGemma4VL = {
      ...baseModel,
      modelName: 'Gemma 4 VL - 2B',
      modelSize: 1.0,
    };
    expect(isModelCompatible(shrunkGemma4VL)).toBe(false);
  });

  it('honours a declared minimum on a device that meets it', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(7.5));
    const gemma4VL = {
      ...baseModel,
      modelName: 'Gemma 4 VL - 2B',
      modelSize: 4.0,
    };
    expect(isModelCompatible(gemma4VL)).toBe(true);
  });

  it('blocks a model that cannot fit on a small device', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(2));
    const model = { ...baseModel, modelName: 'Llama-7B', modelSize: 6.8 };
    expect(isModelCompatible(model)).toBe(false);
  });
});

describe('what each device is allowed to run', () => {
  const CATALOGUE = [
    { modelName: 'LFM 2.5 VL - 450M', family: 'LFM', modelSize: 0.65 },
    { modelName: 'Qwen 2.5 - 0.5B', family: 'Qwen 2.5', modelSize: 0.81 },
    { modelName: 'Qwen 3 - 0.6B', family: 'Qwen 3', modelSize: 0.94 },
    {
      modelName: 'LLaMA 3.2 - 1B - SpinQuant',
      family: 'LLaMA',
      modelSize: 1.14,
    },
    { modelName: 'LFM 2.5 - 1.2B', family: 'LFM', modelSize: 1.14 },
    { modelName: 'Qwen 2.5 - 1.5B', family: 'Qwen 2.5', modelSize: 1.76 },
    { modelName: 'Qwen 3 - 1.7B', family: 'Qwen 3', modelSize: 2.16 },
    { modelName: 'LFM 2.5 VL - 1.6B', family: 'LFM', modelSize: 2.43 },
    { modelName: 'Gemma 4 - 2B', family: 'Gemma 4', modelSize: 2.5 },
    { modelName: 'Qwen 2.5 - 3B', family: 'Qwen 2.5', modelSize: 2.89 },
    { modelName: 'Gemma 4 VL - 2B', family: 'Gemma 4', modelSize: 4.0 },
  ];

  const allowed = (totalGB: number, os: string) => {
    setPlatform(os);
    mockGetTotalMemorySync.mockReturnValue(gb(totalGB));
    return CATALOGUE.filter((model) =>
      isModelCompatible(model as unknown as Model)
    ).map((model) => model.modelName);
  };

  const withSearch = (totalGB: number, os: string) => {
    setPlatform(os);
    mockGetTotalMemorySync.mockReturnValue(gb(totalGB));
    return CATALOGUE.filter(
      (model) =>
        isModelCompatible(model as unknown as Model) &&
        hasMemoryForWebSearch(model)
    ).map((model) => model.modelName);
  };

  it('iPhone SE, 4 GB — jetsam killed the app at 2.29 GiB here', () => {
    expect(allowed(3.8, 'ios')).toEqual([
      'LFM 2.5 VL - 450M',
      'Qwen 2.5 - 0.5B',
      'LLaMA 3.2 - 1B - SpinQuant',
      'LFM 2.5 - 1.2B',
    ]);
    expect(withSearch(3.8, 'ios')).toEqual([
      'LFM 2.5 VL - 450M',
      'Qwen 2.5 - 0.5B',
    ]);
  });

  it('iPhone 12 mini and 13 mini, 4 GB — jetsam killed Qwen 3 0.6B loading at 2.46 GB', () => {
    expect(allowed(3.8, 'ios')).not.toContain('Qwen 3 - 0.6B');
  });

  it('Galaxy A16, 4 GB — the low memory killer reclaimed Qwen 3 0.6B at 2.2 GB rss on the first reply', () => {
    expect(allowed(3.7, 'android')).not.toContain('Qwen 3 - 0.6B');
    expect(allowed(3.7, 'android')).toContain('LFM 2.5 VL - 450M');
  });

  it('6 GB phones keep Qwen 3 0.6B', () => {
    expect(allowed(5.6, 'ios')).toContain('Qwen 3 - 0.6B');
    expect(allowed(5.49, 'android')).toContain('Qwen 3 - 0.6B');
  });

  it('iPhone SE itself — Qwen 3 hung in load for over 15 minutes there', () => {
    const mockGetDeviceId = DeviceInfo.getDeviceId as jest.Mock;
    const mockGetModel = DeviceInfo.getModel as jest.Mock;
    mockGetDeviceId.mockReturnValue('iPhone14,6');
    mockGetModel.mockReturnValue('iPhone SE');

    expect(allowed(3.8, 'ios')).toEqual([
      'LFM 2.5 VL - 450M',
      'Qwen 2.5 - 0.5B',
      'LLaMA 3.2 - 1B - SpinQuant',
      'LFM 2.5 - 1.2B',
    ]);
    expect(
      incompatibilityLabel(
        CATALOGUE.filter((model) => model.family === 'Qwen 3')
      )
    ).toBe("Doesn't run on iPhone SE");

    mockGetModel.mockReturnValue('unknown');
    expect(
      incompatibilityLabel(
        CATALOGUE.filter((model) => model.family === 'Qwen 3')
      )
    ).toBe("Doesn't run on this phone");

    mockGetDeviceId.mockReturnValue('iPhone17,1');
    mockGetModel.mockReturnValue('iPhone 16 Pro');
  });

  it('Galaxy S20 FE, 6 GB — four foreground low-memory kills here', () => {
    expect(allowed(5.49, 'android')).toEqual([
      'LFM 2.5 VL - 450M',
      'Qwen 2.5 - 0.5B',
      'Qwen 3 - 0.6B',
      'LLaMA 3.2 - 1B - SpinQuant',
      'LFM 2.5 - 1.2B',
      'Qwen 2.5 - 1.5B',
      'Qwen 3 - 1.7B',
    ]);
    expect(withSearch(5.49, 'android')).toEqual([
      'LFM 2.5 VL - 450M',
      'Qwen 2.5 - 0.5B',
      'LLaMA 3.2 - 1B - SpinQuant',
      'LFM 2.5 - 1.2B',
      'Qwen 2.5 - 1.5B',
    ]);
  });

  it('8 GB Android — keeps every model it can run today', () => {
    expect(allowed(7.4, 'android')).toEqual(CATALOGUE.map((m) => m.modelName));
  });

  it('12 GB Android — every model, and search alongside all but the measured refusals', () => {
    expect(allowed(11.1, 'android')).toEqual(CATALOGUE.map((m) => m.modelName));
    expect(withSearch(11.1, 'android')).toEqual(
      CATALOGUE.map((m) => m.modelName)
    );
  });
});

describe('getAppMemoryBudgetGB', () => {
  it('is a share of RAM on iOS, where the cap is per process', () => {
    setPlatform('ios');
    mockGetTotalMemorySync.mockReturnValue(gb(3.8));
    expect(getAppMemoryBudgetGB()).toBeLessThan(2.29);
  });

  it('is RAM minus what the system needs on Android, where nothing caps a process', () => {
    setPlatform('android');
    mockGetTotalMemorySync.mockReturnValue(gb(5.49));
    expect(getAppMemoryBudgetGB()).toBeCloseTo(2.99, 2);
  });
});

describe('getDeviceMemoryGB', () => {
  it('returns a positive number', () => {
    expect(getDeviceMemoryGB()).toBeGreaterThan(0);
  });
});

describe('isMemoryConstrained', () => {
  it('counts the RAM left next to the loaded model, not the device total', () => {
    setPlatform('android');
    mockGetTotalMemorySync.mockReturnValue(gb(7.4));
    expect(isMemoryConstrained({ modelSize: 2.5 })).toBe(true);
    expect(isMemoryConstrained({ modelSize: 0.65 })).toBe(false);
  });

  it('falls back to the device threshold when no model is loaded', () => {
    setPlatform('android');
    mockGetTotalMemorySync.mockReturnValue(gb(7.4));
    expect(isMemoryConstrained(null)).toBe(false);
    mockGetTotalMemorySync.mockReturnValue(gb(5.8));
    expect(isMemoryConstrained(undefined)).toBe(true);
  });

  it('reads an 8GB iPhone carrying a vision model as capable, not constrained', () => {
    setPlatform('ios');
    mockGetTotalMemorySync.mockReturnValue(gb(8));
    expect(isMemoryConstrained({ modelSize: 3 })).toBe(false);
  });

  it('still rules out the smallest iPhone', () => {
    setPlatform('ios');
    mockGetTotalMemorySync.mockReturnValue(gb(4));
    expect(isMemoryConstrained({ modelSize: 1 })).toBe(true);
  });

  it('keeps the same headroom constrained on Android, where the system takes its share up front', () => {
    setPlatform('android');
    mockGetTotalMemorySync.mockReturnValue(gb(8));
    expect(isMemoryConstrained({ modelSize: 3 })).toBe(true);
  });
});

describe('hasMemoryForWebSearch', () => {
  const gemma = { modelName: 'Gemma 4 - 2B', family: 'Gemma 4' };
  const lfm = { modelName: 'LFM 2.5 VL - 450M', family: 'LFM' };

  it('refuses a measured-heavy model on a phone below its floor', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(5.5));
    expect(hasMemoryForWebSearch(gemma)).toBe(false);
  });

  it('allows the same model where the memory is there', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(12));
    expect(hasMemoryForWebSearch(gemma)).toBe(true);
  });

  it('leaves models without a measured floor alone, even on a small phone', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(3.7));
    expect(hasMemoryForWebSearch(lfm)).toBe(true);
  });

  it('does not disable the feature when the memory figure is unreadable', () => {
    mockGetTotalMemorySync.mockImplementation(() => {
      throw new Error('no such thing');
    });
    expect(hasMemoryForWebSearch(gemma)).toBe(true);
  });
});

describe('hasMemoryForDictation', () => {
  const mockAvailableBytes = getAvailableMemoryBytes as jest.Mock;
  const lfm3 = { modelName: 'LFM 3 - 1.7B', modelSize: 1.27 };

  afterEach(() => mockAvailableBytes.mockReturnValue(null));

  it('refuses dictation on iOS when the process limit leaves less than Whisper grows to', () => {
    setPlatform('ios');
    mockAvailableBytes.mockReturnValue(gb(0.56));
    expect(hasMemoryForDictation(lfm3)).toBe(false);
  });

  it('allows it on iOS when a 6 GB phone still has room next to the same model', () => {
    setPlatform('ios');
    mockAvailableBytes.mockReturnValue(gb(1.2));
    expect(hasMemoryForDictation(lfm3)).toBe(true);
  });

  it('trusts the live iOS reading over the RAM figure', () => {
    setPlatform('ios');
    mockGetTotalMemorySync.mockReturnValue(gb(12));
    mockAvailableBytes.mockReturnValue(gb(0.5));
    expect(hasMemoryForDictation(lfm3)).toBe(false);
  });

  it('refuses it on a 4 GB Android phone already holding a 1B model', () => {
    setPlatform('android');
    mockGetTotalMemorySync.mockReturnValue(gb(3.74));
    expect(hasMemoryForDictation({ modelSize: 1.16 })).toBe(false);
  });

  it('allows it on an 8 GB Android phone with the same model', () => {
    setPlatform('android');
    mockGetTotalMemorySync.mockReturnValue(gb(8));
    expect(hasMemoryForDictation({ modelSize: 1.16 })).toBe(true);
  });

  it('keeps the model when no model cost is known', () => {
    setPlatform('android');
    mockGetTotalMemorySync.mockReturnValue(gb(3.74));
    expect(hasMemoryForDictation(null)).toBe(true);
  });
});

describe('isHighMemoryDevice', () => {
  it('counts the RAM left next to the loaded model, not the device total', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(13));
    expect(isHighMemoryDevice({ modelSize: 2 })).toBe(true);
    expect(isHighMemoryDevice({ modelSize: 6 })).toBe(false);
  });

  it('falls back to the device threshold when no model is loaded', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(12));
    expect(isHighMemoryDevice(null)).toBe(true);
    mockGetTotalMemorySync.mockReturnValue(gb(6));
    expect(isHighMemoryDevice(undefined)).toBe(false);
  });

  it('does not force the download when the memory figure is unreadable', () => {
    mockGetTotalMemorySync.mockImplementation(() => {
      throw new Error('no such thing');
    });
    expect(isHighMemoryDevice({ modelSize: 2 })).toBe(false);
  });
});

describe('a 4 GB Android phone is offered something to run', () => {
  const smallest: Model = {
    ...baseModel,
    modelName: 'LFM 2.5 VL - 450M',
    modelSize: 0.65,
  };
  const midsize: Model = {
    ...baseModel,
    modelName: 'Qwen 3 - 1.7B',
    modelSize: 2.16,
  };

  beforeEach(() => {
    setPlatform('android');
    mockGetTotalMemorySync.mockReturnValue(gb(3.87));
  });

  it('leaves room for the smallest shipped model', () => {
    expect(isModelCompatible(smallest)).toBe(true);
  });

  it('offers web search alongside that model', () => {
    expect(hasMemoryForWebSearch(smallest)).toBe(true);
  });

  it('still keeps a 1.7B model out, which only fits by swapping', () => {
    expect(isModelCompatible(midsize)).toBe(false);
  });

  it('holds the full reserve back once the device is large enough', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(8));
    expect(getAppMemoryBudgetGB()).toBeCloseTo(5.5);
  });
});

describe('declared floors read the nominal RAM, not the bytes the OS reports', () => {
  const gemma = {
    modelName: 'Gemma 4 - 2B',
    family: 'Gemma 4',
    modelSize: 2.9,
  };

  it('lets an 8 GB iPhone that reports 7.6 GB search with Gemma 4 2B', () => {
    setPlatform('ios');
    mockGetTotalMemorySync.mockReturnValue(gb(7.6));
    expect(hasMemoryForWebSearch(gemma)).toBe(true);
  });

  it('still keeps Gemma 4 2B off web search on a 6 GB phone reporting 5.5 GB', () => {
    mockGetTotalMemorySync.mockReturnValue(gb(5.5));
    expect(hasMemoryForWebSearch(gemma)).toBe(false);
  });
});

describe('the starting models offered on a first run', () => {
  const { getStartingModels, DEFAULT_MODELS } = jest.requireActual(
    '../constants/default-models'
  );
  const byName = (name: string) =>
    DEFAULT_MODELS.find((m: Model) => m.modelName === name);

  it('offers nothing the model list would mark as unable to run (S20 FE)', () => {
    setPlatform('android');
    const ram = 5763304 / 1024 / 1024;
    mockGetTotalMemorySync.mockReturnValue(gb(ram));

    const offered = getStartingModels(ram);

    expect(offered.length).toBeGreaterThan(0);
    offered.forEach((name: string) =>
      expect(isModelCompatible(byName(name))).toBe(true)
    );
  });

  it('takes the next model down the list rather than leaving the slot to one that cannot run', () => {
    setPlatform('android');
    const ram = 5763304 / 1024 / 1024;
    mockGetTotalMemorySync.mockReturnValue(gb(ram));

    expect(getStartingModels(ram)).not.toContain('LFM 2.5 VL - 1.6B');
    expect(getStartingModels(ram)).toContain('Qwen 3 - 0.6B');
  });

  it('still fills three slots on a device with room for them', () => {
    setPlatform('android');
    mockGetTotalMemorySync.mockReturnValue(gb(12));

    expect(getStartingModels(12)).toHaveLength(3);
  });
});

describe('incompatibilityLabel', () => {
  it('names the RAM a model declares it needs', () => {
    const model = { ...baseModel, modelName: 'Gemma 4 VL - 2B' };
    expect(incompatibilityLabel([model])).toBe('Needs 7 GB RAM');
  });

  it('names the smallest phone whose budget fits the model', () => {
    setPlatform('ios');
    const model = { ...baseModel, modelSize: 2.4 };
    const ramGB = requiredDeviceRamGB(model)!;
    expect(isModelCompatibleWithRam(model, ramGB)).toBe(true);
    expect(isModelCompatibleWithRam(model, ramGB - 1)).toBe(false);
    expect(incompatibilityLabel([model])).toBe(`Needs ${ramGB} GB RAM`);
  });

  it('never tells a phone it needs the RAM it already has', () => {
    setPlatform('ios');
    mockGetTotalMemorySync.mockReturnValue(gb(5.6));
    const model = { ...baseModel, modelSize: 2.5 };
    expect(isModelCompatible(model)).toBe(false);
    expect(incompatibilityLabel([model])).not.toBe('Needs 6 GB RAM');
  });

  it('names the lightest variant of a family', () => {
    const models = [
      { ...baseModel, modelSize: 4 },
      { ...baseModel, modelSize: 1.2 },
    ];
    expect(incompatibilityLabel(models)).toBe(
      `Needs ${requiredDeviceRamGB(models[1]!)} GB RAM`
    );
  });

  it('falls back to Incompatible when no size is known', () => {
    expect(incompatibilityLabel([{ ...baseModel, modelSize: undefined }])).toBe(
      'Incompatible'
    );
  });
});
