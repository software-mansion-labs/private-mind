let mockBlobUtilLoads = 0;
let mockMainEntryReads: string[] = [];

const mockLegacyEntryExports = new Set([
  'initExecutorch',
  'ResourceFetcher',
  'ResourceFetcherUtils',
  'RnExecutorchErrorCode',
]);

jest.mock('react-native-blob-util', () => {
  mockBlobUtilLoads += 1;
  return { __esModule: true, default: { fs: { hash: jest.fn() } } };
});
jest.mock('react-native-executorch', () => {
  const shared = {
    ...jest.requireActual('react-native-executorch'),
    initExecutorch: jest.fn(),
  };
  return new Proxy(shared, {
    get: (target, key) => {
      const readsMainEntry =
        typeof key === 'string' &&
        key !== '__esModule' &&
        !mockLegacyEntryExports.has(key);
      if (readsMainEntry) mockMainEntryReads.push(key);
      return target[key as keyof typeof target];
    },
  });
});
jest.mock('expo-router', () => ({}));
jest.mock('expo-router/drawer', () => ({}));
jest.mock('expo-router/react-navigation', () => ({}));
jest.mock('react-native-rag', () => ({}));
jest.mock('@react-native-rag/op-sqlite', () => ({}));
jest.mock('@op-engineering/op-sqlite', () => ({}));
jest.mock('react-native-webview', () => ({}));
jest.mock('react-native-streamdown', () => ({}));

const ROUTES_A_COLD_START_EVALUATES = [
  '../app/_layout',
  '../app/(drawer)/_layout',
  '../app/(modals)/model-hub/_layout',
  '../app/(modals)/settings/_layout',
  '../app/(drawer)/index',
  '../app/(drawer)/chat/[id]',
  '../app/(modals)/onboarding',
  '../app/(modals)/select-starting-model',
];

beforeEach(() => {
  mockBlobUtilLoads = 0;
  mockMainEntryReads = [];
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

const evaluate = (route: string) =>
  jest.isolateModules(() => {
    require(route);
  });

describe('starting the app', () => {
  it.each(ROUTES_A_COLD_START_EVALUATES)(
    'evaluates %s without loading react-native-blob-util',
    (route) => {
      evaluate(route);

      expect(mockBlobUtilLoads).toBe(0);
    }
  );

  it.each(ROUTES_A_COLD_START_EVALUATES)(
    'evaluates %s without reading the react-native-executorch main entry, which loads react-native-blob-util',
    (route) => {
      evaluate(route);

      expect(mockMainEntryReads).toEqual([]);
    }
  );
});
