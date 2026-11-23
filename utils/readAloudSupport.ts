import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import {
  READ_ALOUD_MIN_RAM_BYTES_ANDROID,
  READ_ALOUD_MIN_RAM_BYTES_IOS,
} from '../constants/read-aloud';
import { useSettingsStore } from '../store/settingsStore';
import {
  readAloudConfigKey,
  speedVerdictFor,
  type SpeedVerdict,
} from './readAloudDelivery';

const BYTES_PER_GB = 1024 * 1024 * 1024;

export const readAloudMinRamBytes = (os: string): number =>
  os === 'ios'
    ? READ_ALOUD_MIN_RAM_BYTES_IOS
    : READ_ALOUD_MIN_RAM_BYTES_ANDROID;

export const isReadAloudSupportedOn = (
  os: string,
  reportedRamBytes: number
): boolean =>
  Math.ceil(reportedRamBytes / BYTES_PER_GB) >=
  Math.ceil(readAloudMinRamBytes(os) / BYTES_PER_GB);

export const hasReadAloudRam = (): boolean => {
  try {
    return isReadAloudSupportedOn(Platform.OS, DeviceInfo.getTotalMemorySync());
  } catch {
    return true;
  }
};

export const isReadAloudAllowed = (
  hasRam: boolean,
  verdict: SpeedVerdict,
  useAnyway: boolean
): boolean => hasRam && (verdict !== 'too-slow' || useAnyway);

export const currentSpeedVerdict = (): SpeedVerdict => {
  const { readAloudEngine, readAloudQuality, readAloudSpeedByConfig } =
    useSettingsStore.getState();
  const key = readAloudConfigKey(
    Platform.OS,
    readAloudEngine,
    readAloudQuality
  );
  return speedVerdictFor(readAloudSpeedByConfig[key]);
};

export const isReadAloudSupported = (): boolean =>
  isReadAloudAllowed(
    hasReadAloudRam(),
    currentSpeedVerdict(),
    useSettingsStore.getState().readAloudUseAnyway
  );
