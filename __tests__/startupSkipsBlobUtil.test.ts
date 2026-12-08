let mockBlobUtilLoads = 0;

jest.mock('react-native-blob-util', () => {
  mockBlobUtilLoads += 1;
  return { __esModule: true, default: { fs: { hash: jest.fn() } } };
});
jest.mock('expo-router', () => ({}));
jest.mock('expo-router/drawer', () => ({}));
jest.mock('expo-router/react-navigation', () => ({}));
jest.mock('react-native-rag', () => ({}));
jest.mock('@react-native-rag/op-sqlite', () => ({}));
jest.mock('@op-engineering/op-sqlite', () => ({}));
jest.mock('react-native-webview', () => ({}));
jest.mock('react-native-streamdown', () => ({}));
jest.mock('react-native-executorch/legacy', () => ({
  ...jest.requireActual('react-native-executorch/legacy'),
  initExecutorch: jest.fn(),
}));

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
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('starting the app', () => {
  it.each(ROUTES_A_COLD_START_EVALUATES)(
    'evaluates %s without loading react-native-blob-util',
    (route) => {
      jest.isolateModules(() => {
        require(route);
      });

      expect(mockBlobUtilLoads).toBe(0);
    }
  );
});
