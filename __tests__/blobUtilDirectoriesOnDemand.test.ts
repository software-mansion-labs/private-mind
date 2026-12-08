let mockBlobUtilLoads = 0;
const mockGetConstants = jest.fn(() => ({
  DocumentDir: '/data/user/0/app/files',
  CacheDir: '/data/user/0/app/cache',
  SDCardDir: '/storage/emulated/0/Android/data/app/files',
  DCIMDir: '/storage/emulated/0/Android/data/app/files/DCIM',
}));
const mockStat = jest.fn(
  (_path: string, done: (error: unknown, stat: unknown) => void) =>
    done('ENOENT', null)
);

jest.mock('react-native-blob-util/codegenSpecs/NativeBlobUtils', () => ({
  __esModule: true,
  default: {
    getConstants: mockGetConstants,
    stat: mockStat,
    hash: jest.fn(async () => 'digest'),
    fetchBlob: jest.fn(),
    fetchBlobForm: jest.fn(),
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  },
}));
jest.mock('react-native-blob-util', () => {
  mockBlobUtilLoads += 1;
  return jest.requireActual('react-native-blob-util/index.js');
});
jest.mock(
  '../node_modules/react-native-executorch/lib/module/native/NativeRnExecutorch',
  () => ({ __esModule: true, default: { install: jest.fn() } })
);
jest.mock('verbalis/core', () => ({}));
jest.mock('verbalis/de', () => ({}));
jest.mock('verbalis/en', () => ({}));
jest.mock('verbalis/es', () => ({}));
jest.mock('verbalis/fr', () => ({}));
jest.mock('verbalis/it', () => ({}));
jest.mock('verbalis/pl', () => ({}));
jest.mock('verbalis/pt', () => ({}));

type BlobUtil = typeof import('react-native-blob-util').default;

const REAL_EXECUTORCH =
  '../node_modules/react-native-executorch/lib/module/index.js';
const HF_MODEL_URL =
  'https://huggingface.co/software-mansion/model/resolve/v1/model.pte';

const anyNativeValue = (): unknown =>
  new Proxy(function nativeStub() {}, {
    get: (_target, key) => {
      if (key === 'then') return undefined;
      if (key === Symbol.toPrimitive) return () => 0;
      return anyNativeValue();
    },
    apply: () => anyNativeValue(),
    construct: () => anyNativeValue() as object,
  });

const realBlobUtil = (): BlobUtil => require('react-native-blob-util').default;

const realExecutorch = () => {
  (globalThis as Record<string, unknown>).__rnexecutorch_jsi__ =
    anyNativeValue();
  return require(REAL_EXECUTORCH);
};

beforeEach(() => {
  jest.resetModules();
  mockBlobUtilLoads = 0;
  mockGetConstants.mockClear();
  mockStat.mockClear();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  delete (globalThis as Record<string, unknown>).__rnexecutorch_jsi__;
});

describe('react-native-blob-util directories', () => {
  it('are not asked of the native module when the library is imported', () => {
    realBlobUtil();

    expect(mockGetConstants).not.toHaveBeenCalled();
  });

  it('are asked of the native module once, on the first read', () => {
    const { fs } = realBlobUtil();

    expect(fs.dirs.DocumentDir).toBe('/data/user/0/app/files');
    expect(fs.dirs.CacheDir).toBe('/data/user/0/app/cache');
    expect({ ...fs.dirs }).toMatchObject({
      SDCardDir: '/storage/emulated/0/Android/data/app/files',
      DCIMDir: '/storage/emulated/0/Android/data/app/files/DCIM',
    });
    expect(mockGetConstants).toHaveBeenCalledTimes(1);
  });

  it('are not needed to hash a file', async () => {
    await expect(
      realBlobUtil().fs.hash('/data/model.pte', 'sha256')
    ).resolves.toBe('digest');

    expect(mockGetConstants).not.toHaveBeenCalled();
  });
});

describe('react-native-executorch and react-native-blob-util directories', () => {
  it('importing react-native-executorch loads the library but does not ask for them', () => {
    expect(realExecutorch().createTextEmbedder).toBeInstanceOf(Function);

    expect(mockBlobUtilLoads).toBe(1);
    expect(mockGetConstants).not.toHaveBeenCalled();
  });

  it('its downloads still land in the external files directory on Android', async () => {
    jest.replaceProperty(require('react-native').Platform, 'OS', 'android');
    const { download } = realExecutorch();

    download(HF_MODEL_URL).catch(() => undefined);
    await new Promise((resolve) => setImmediate(resolve));

    expect(mockStat.mock.calls[0][0]).toMatch(
      /^\/storage\/emulated\/0\/Android\/data\/app\/files\/react-native-executorch\/\d+_model\.pte$/
    );
  });

  it('its downloads still land in the documents directory on iOS', async () => {
    jest.replaceProperty(require('react-native').Platform, 'OS', 'ios');
    const { download } = realExecutorch();

    download(HF_MODEL_URL).catch(() => undefined);
    await new Promise((resolve) => setImmediate(resolve));

    expect(mockStat.mock.calls[0][0]).toMatch(
      /^\/data\/user\/0\/app\/files\/react-native-executorch\/\d+_model\.pte$/
    );
  });
});
