import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import { renderHook } from '@testing-library/react-native';
import { useSettingsStore } from '../store/settingsStore';
import { useReadAloudSupported } from '../hooks/useReadAloudSupported';
import {
  currentSpeedVerdict,
  hasReadAloudRam,
  isReadAloudAllowed,
  isReadAloudSupported,
  isReadAloudSupportedOn,
} from '../utils/readAloudSupport';

const GB = 1024 * 1024 * 1024;
const setRam = (gb: number) =>
  (DeviceInfo.getTotalMemorySync as jest.Mock).mockReturnValue(gb * GB);

beforeEach(() => {
  setRam(8);
  useSettingsStore.setState({
    readAloudSpeedByConfig: {},
    readAloudUseAnyway: false,
    readAloudEngine: 'auto',
    readAloudQuality: 'balanced',
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('RAM floors', () => {
  it('needs 6 GB on iOS, tolerating the slightly lower reported size', () => {
    expect(isReadAloudSupportedOn('ios', 5.6 * GB)).toBe(true);
    expect(isReadAloudSupportedOn('ios', 5.0 * GB)).toBe(false);
    expect(isReadAloudSupportedOn('ios', 4 * GB)).toBe(false);
  });

  it('needs 6 GB on Android too', () => {
    expect(isReadAloudSupportedOn('android', 5.7 * GB)).toBe(true);
    expect(isReadAloudSupportedOn('android', 5.0 * GB)).toBe(false);
    expect(isReadAloudSupportedOn('android', 12 * GB)).toBe(true);
  });

  it('reads the total RAM of this device', () => {
    setRam(4);
    expect(hasReadAloudRam()).toBe(false);
    setRam(6);
    expect(hasReadAloudRam()).toBe(true);
  });

  it('does not block when the RAM cannot be read', () => {
    (DeviceInfo.getTotalMemorySync as jest.Mock).mockImplementation(() => {
      throw new Error('no memory info');
    });
    expect(hasReadAloudRam()).toBe(true);
  });
});

describe('isReadAloudAllowed', () => {
  it.each([
    [true, 'unknown', false, true],
    [true, 'good', false, true],
    [true, 'slow', false, true],
    [true, 'too-slow', false, false],
    [true, 'too-slow', true, true],
    [false, 'good', true, false],
    [false, 'too-slow', true, false],
  ] as const)(
    'ram %s, verdict %s, use anyway %s gives %s',
    (ram, verdict, anyway, allowed) => {
      expect(isReadAloudAllowed(ram, verdict, anyway)).toBe(allowed);
    }
  );
});

describe('isReadAloudSupported', () => {
  it('turns off below the RAM floor', () => {
    setRam(4);
    expect(isReadAloudSupported()).toBe(false);
  });

  it('turns off for the config judged too slow, until used anyway', () => {
    useSettingsStore.setState({
      readAloudSpeedByConfig: { 'ios:balanced': 2 },
    });
    expect(currentSpeedVerdict()).toBe('too-slow');
    expect(isReadAloudSupported()).toBe(false);
    useSettingsStore.setState({ readAloudUseAnyway: true });
    expect(isReadAloudSupported()).toBe(true);
  });

  it('judges each config by its own factor on Android', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useSettingsStore.setState({
      readAloudEngine: 'gpu',
      readAloudSpeedByConfig: { 'cpu:balanced': 3, 'gpu:balanced': 0.4 },
    });
    expect(isReadAloudSupported()).toBe(true);
    useSettingsStore.setState({ readAloudEngine: 'cpu' });
    expect(isReadAloudSupported()).toBe(false);
  });
});

describe('useReadAloudSupported', () => {
  it('follows the verdict and the use-anyway choice', () => {
    const { result } = renderHook(() => useReadAloudSupported());
    expect(result.current).toBe(true);
    useSettingsStore.setState({
      readAloudSpeedByConfig: { 'ios:balanced': 2 },
    });
    expect(renderHook(() => useReadAloudSupported()).result.current).toBe(
      false
    );
  });

  it('is false below the RAM floor', () => {
    setRam(4);
    expect(renderHook(() => useReadAloudSupported()).result.current).toBe(
      false
    );
  });
});
