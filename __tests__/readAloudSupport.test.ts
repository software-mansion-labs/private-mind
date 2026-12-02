import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import { renderHook } from '@testing-library/react-native';
import { useSettingsStore } from '../store/settingsStore';
import { useReadAloudSupported } from '../hooks/read-aloud/useReadAloudSupported';
import {
  currentSpeedVerdict,
  hasReadAloudRam,
  isReadAloudAllowed,
  isReadAloudSupported,
  isReadAloudSupportedOn,
} from '../utils/read-aloud/readAloudSupport';

const GB = 1024 * 1024 * 1024;
const setRam = (gb: number) =>
  (DeviceInfo.getTotalMemorySync as jest.Mock).mockReturnValue(gb * GB);

beforeEach(() => {
  setRam(8);
  useSettingsStore.setState({
    readAloudSpeedByConfig: {},
    readAloudUseAnyway: false,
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

  it('judges Android by the CPU factor alone, whatever a GPU run once measured', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useSettingsStore.setState({
      readAloudSpeedByConfig: { 'cpu:balanced': 3, 'gpu:balanced': 0.4 },
    });
    expect(currentSpeedVerdict()).toBe('too-slow');
    expect(isReadAloudSupported()).toBe(false);
  });
});

describe('isReadAloudSupported under automatic quality on Android', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
    useSettingsStore.setState({ readAloudQuality: 'auto' });
  });

  it('stays on while a lower quality has not been measured', () => {
    useSettingsStore.setState({
      readAloudSpeedByConfig: { 'cpu:balanced': 3 },
    });
    expect(isReadAloudSupported()).toBe(true);
  });

  it('turns off when the CPU is too slow, with no other engine to try', () => {
    useSettingsStore.setState({
      readAloudSpeedByConfig: { 'cpu:balanced': 3, 'cpu:fast': 3 },
    });
    expect(currentSpeedVerdict()).toBe('too-slow');
    expect(isReadAloudSupported()).toBe(false);
  });

  it('turns back on with "Use on this phone anyway"', () => {
    useSettingsStore.setState({
      readAloudSpeedByConfig: { 'cpu:balanced': 3, 'cpu:fast': 3 },
      readAloudUseAnyway: true,
    });
    expect(isReadAloudSupported()).toBe(true);
  });

  it('keeps the old behaviour with an explicit quality', () => {
    useSettingsStore.setState({
      readAloudQuality: 'fast',
      readAloudSpeedByConfig: { 'cpu:fast': 3 },
    });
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
