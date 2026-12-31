import { Platform } from 'react-native';
import {
  hasHeadroomFor,
  hasHeadroomToLoad,
  headroomGB,
  modelLoadMemoryGB,
  requiredHeadroomGB,
  stepMemoryGB,
} from '../utils/memoryHeadroom';
import { getAvailableMemoryBytes } from '../modules/memory-probe';
import {
  MEMORY_HEADROOM_MARGIN_GB,
  MODEL_LOAD_COST_GB,
  STEP_MEMORY_GB,
} from '../constants/device-memory';

jest.mock('../modules/memory-probe', () => ({
  getAvailableMemoryBytes: jest.fn(() => null),
}));

const mockAvailableBytes = getAvailableMemoryBytes as jest.Mock;
const gb = (value: number) => value * 1024 * 1024 * 1024;

const setPlatform = (os: string) => {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
};
const ORIGINAL_OS = Platform.OS;

beforeEach(() => {
  setPlatform('ios');
  mockAvailableBytes.mockReset();
  mockAvailableBytes.mockReturnValue(null);
});
afterEach(() => setPlatform(ORIGINAL_OS));

describe('headroomGB', () => {
  it('converts the native byte reading to gigabytes', () => {
    mockAvailableBytes.mockReturnValue(gb(1.5));
    expect(headroomGB()).toBeCloseTo(1.5);
  });

  it('is null when there is no native reading', () => {
    expect(headroomGB()).toBeNull();
  });
});

describe('requiredHeadroomGB', () => {
  it('is the step cost plus the safety margin', () => {
    expect(requiredHeadroomGB('webSearch')).toBeCloseTo(
      STEP_MEMORY_GB.ios.webSearch + MEMORY_HEADROOM_MARGIN_GB
    );
  });
});

describe('hasHeadroomFor', () => {
  it('never blocks when the platform gives no reading', () => {
    expect(hasHeadroomFor('webSearch')).toBe(true);
    expect(hasHeadroomFor('digest')).toBe(true);
  });

  it('blocks when the reading is just below what the step needs', () => {
    mockAvailableBytes.mockReturnValue(
      gb(requiredHeadroomGB('webSearch') - 0.01)
    );
    expect(hasHeadroomFor('webSearch')).toBe(false);
  });

  it('allows the step when the reading is exactly what it needs', () => {
    mockAvailableBytes.mockReturnValue(gb(requiredHeadroomGB('webSearch')));
    expect(hasHeadroomFor('webSearch')).toBe(true);
  });

  it('allows the step when the reading is above what it needs', () => {
    mockAvailableBytes.mockReturnValue(gb(requiredHeadroomGB('webSearch') + 1));
    expect(hasHeadroomFor('webSearch')).toBe(true);
  });

  it('judges each step by its own cost', () => {
    mockAvailableBytes.mockReturnValue(gb(1.1));
    expect(hasHeadroomFor('dictation')).toBe(true);
    expect(hasHeadroomFor('webSearch')).toBe(false);
  });

  it('allows the step when reading the probe throws', () => {
    mockAvailableBytes.mockImplementation(() => {
      throw new Error('probe failed');
    });
    expect(hasHeadroomFor('image')).toBe(true);
  });
});

describe('the table row follows the platform', () => {
  it('uses the iOS row on iOS', () => {
    setPlatform('ios');
    expect(stepMemoryGB('dictation')).toBe(STEP_MEMORY_GB.ios.dictation);
  });

  it('uses the Android row on Android', () => {
    setPlatform('android');
    expect(stepMemoryGB('dictation')).toBe(STEP_MEMORY_GB.android.dictation);
  });

  it('prices the tool prefix priming on both platforms', () => {
    expect(STEP_MEMORY_GB.ios.toolPrefix).toBeGreaterThan(0);
    expect(STEP_MEMORY_GB.android.toolPrefix).toBeGreaterThan(0);
    setPlatform('ios');
    expect(stepMemoryGB('toolPrefix')).toBe(STEP_MEMORY_GB.ios.toolPrefix);
    setPlatform('android');
    expect(stepMemoryGB('toolPrefix')).toBe(STEP_MEMORY_GB.android.toolPrefix);
  });

  it('needs less for dictation on Android than on iOS', () => {
    setPlatform('ios');
    const ios = requiredHeadroomGB('dictation');
    setPlatform('android');
    expect(requiredHeadroomGB('dictation')).toBeLessThan(ios);
  });

  it('lets the same reading pass dictation on Android and fail it on iOS', () => {
    mockAvailableBytes.mockReturnValue(gb(0.7));
    setPlatform('ios');
    expect(hasHeadroomFor('dictation')).toBe(false);
    setPlatform('android');
    expect(hasHeadroomFor('dictation')).toBe(true);
  });
});

describe('modelLoadMemoryGB', () => {
  it('counts the whole file size on iOS', () => {
    setPlatform('ios');
    expect(modelLoadMemoryGB(2)).toBeCloseTo(
      2 * MODEL_LOAD_COST_GB.ios.perSizeGB + MODEL_LOAD_COST_GB.ios.baseGB
    );
    expect(modelLoadMemoryGB(2)).toBeCloseTo(2);
  });

  it('adds a fixed base to a share of the file size on Android', () => {
    setPlatform('android');
    expect(modelLoadMemoryGB(2)).toBeCloseTo(
      2 * MODEL_LOAD_COST_GB.android.perSizeGB +
        MODEL_LOAD_COST_GB.android.baseGB
    );
    expect(modelLoadMemoryGB(2)).toBeCloseTo(1.4);
  });

  it('charges a small Android model more than its file size, as measured on the A16', () => {
    setPlatform('android');
    expect(modelLoadMemoryGB(0.65)).toBeGreaterThan(0.75);
  });
});

describe.each(['ios', 'android'])('hasHeadroomToLoad on %s', (os) => {
  const model = { modelSize: 3 };
  const required = () => modelLoadMemoryGB(3) + MEMORY_HEADROOM_MARGIN_GB;

  beforeEach(() => setPlatform(os));

  it('blocks when the reading is just below the file size plus the margin', () => {
    mockAvailableBytes.mockReturnValue(gb(required() - 0.01));
    expect(hasHeadroomToLoad(model)).toBe(false);
  });

  it('allows the load when the reading is exactly what it needs', () => {
    mockAvailableBytes.mockReturnValue(gb(required()));
    expect(hasHeadroomToLoad(model)).toBe(true);
  });

  it('allows the load when the reading is above what it needs', () => {
    mockAvailableBytes.mockReturnValue(gb(required() + 1));
    expect(hasHeadroomToLoad(model)).toBe(true);
  });

  it('allows the load when the platform gives no reading', () => {
    expect(hasHeadroomToLoad(model)).toBe(true);
  });

  it('allows the load when the model has no size, even with no memory left', () => {
    mockAvailableBytes.mockReturnValue(gb(0));
    expect(hasHeadroomToLoad({})).toBe(true);
    expect(hasHeadroomToLoad({ modelSize: null })).toBe(true);
    expect(hasHeadroomToLoad({ modelSize: 0 })).toBe(true);
    expect(hasHeadroomToLoad(null)).toBe(true);
    expect(hasHeadroomToLoad(undefined)).toBe(true);
  });

  it('allows the load when reading the probe throws', () => {
    mockAvailableBytes.mockImplementation(() => {
      throw new Error('probe failed');
    });
    expect(hasHeadroomToLoad(model)).toBe(true);
  });

  it('blocks when free memory is already below zero', () => {
    mockAvailableBytes.mockReturnValue(-gb(0.1));
    expect(hasHeadroomToLoad(model)).toBe(false);
  });

  it('counts the memory the replaced model gives back', () => {
    const replaced = { modelSize: 2 };
    const reading = required() - modelLoadMemoryGB(2);
    mockAvailableBytes.mockReturnValue(gb(reading));
    expect(hasHeadroomToLoad(model)).toBe(false);
    expect(hasHeadroomToLoad(model, replaced)).toBe(true);
  });

  it('blocks a switch whose freed memory still falls short', () => {
    const replaced = { modelSize: 2 };
    const reading = required() - modelLoadMemoryGB(2) - 0.01;
    mockAvailableBytes.mockReturnValue(gb(reading));
    expect(hasHeadroomToLoad(model, replaced)).toBe(false);
  });
});

describe('hasHeadroomToLoad across platforms', () => {
  it('lets the same reading load on Android and refuse on iOS', () => {
    mockAvailableBytes.mockReturnValue(gb(2.1));
    setPlatform('ios');
    expect(hasHeadroomToLoad({ modelSize: 2 })).toBe(false);
    setPlatform('android');
    expect(hasHeadroomToLoad({ modelSize: 2 })).toBe(true);
  });
});

describe('hasHeadroomToLoad for a model with a measured Android cost', () => {
  const lfm25 = { modelName: 'LFM 2.5 - 1.2B', modelSize: 0.82 };
  const sameSizeUnmeasured = { modelName: 'Other 1.2B', modelSize: 0.82 };

  it('starts LFM 2.5 1.2B on a 4 GB phone that has about 0.9 GB free', () => {
    setPlatform('android');
    mockAvailableBytes.mockReturnValue(gb(0.9));
    expect(hasHeadroomToLoad(lfm25)).toBe(true);
    expect(hasHeadroomToLoad(sameSizeUnmeasured)).toBe(false);
  });

  it('still refuses LFM 2.5 1.2B below its measured cost plus the margin', () => {
    setPlatform('android');
    mockAvailableBytes.mockReturnValue(gb(0.8));
    expect(hasHeadroomToLoad(lfm25)).toBe(false);
  });

  it('keeps the size formula on iOS', () => {
    setPlatform('ios');
    mockAvailableBytes.mockReturnValue(gb(0.9));
    expect(hasHeadroomToLoad(lfm25)).toBe(false);
  });

  it('starts LFM 2.5 VL 450M at its measured cost plus the margin and refuses just below', () => {
    const vl450m = { modelName: 'LFM 2.5 VL - 450M', modelSize: 0.65 };
    setPlatform('android');
    mockAvailableBytes.mockReturnValue(gb(0.9));
    expect(hasHeadroomToLoad(vl450m)).toBe(true);
    mockAvailableBytes.mockReturnValue(gb(0.85));
    expect(hasHeadroomToLoad(vl450m)).toBe(false);
  });
});
