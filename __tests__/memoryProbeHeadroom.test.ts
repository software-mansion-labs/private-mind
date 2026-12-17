import { Platform } from 'react-native';

const mockGetAvailableBytes = jest.fn();

jest.mock('expo', () => ({
  requireOptionalNativeModule: () => ({
    getPhysFootprintBytes: () => 0,
    getAvailableBytes: () => mockGetAvailableBytes(),
  }),
}));

const { getAvailableMemoryBytes } = require('../modules/memory-probe');

const setPlatform = (os: string) => {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
};
const ORIGINAL_OS = Platform.OS;

afterEach(() => setPlatform(ORIGINAL_OS));

describe('getAvailableMemoryBytes', () => {
  it('keeps a negative Android reading, since lmkd kills around zero', () => {
    setPlatform('android');
    mockGetAvailableBytes.mockReturnValue(-50_000_000);
    expect(getAvailableMemoryBytes()).toBe(-50_000_000);
  });

  it('is null when the Android module cannot read memory', () => {
    setPlatform('android');
    mockGetAvailableBytes.mockReturnValue(null);
    expect(getAvailableMemoryBytes()).toBeNull();
  });

  it('treats a zero iOS reading as no limit, as the simulator reports', () => {
    setPlatform('ios');
    mockGetAvailableBytes.mockReturnValue(0);
    expect(getAvailableMemoryBytes()).toBeNull();
  });

  it('passes a positive reading through', () => {
    setPlatform('ios');
    mockGetAvailableBytes.mockReturnValue(1_000_000);
    expect(getAvailableMemoryBytes()).toBe(1_000_000);
  });
});
