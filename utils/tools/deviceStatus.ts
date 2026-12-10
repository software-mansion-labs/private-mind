import DeviceInfo from 'react-native-device-info';
import type { DeviceStatus } from './chatTools';

const orNull = async <T>(read: () => Promise<T>): Promise<T | null> => {
  try {
    return await read();
  } catch {
    return null;
  }
};

const knownBatteryLevel = (level: number | null): number | null =>
  level === null || level < 0 ? null : level;

const knownBytes = (bytes: number | null): number | null =>
  bytes === null || bytes < 0 ? null : bytes;

export const readDeviceStatus = async (): Promise<DeviceStatus> => {
  const [batteryLevel, charging, freeStorageBytes, totalStorageBytes] =
    await Promise.all([
      orNull(() => DeviceInfo.getBatteryLevel()),
      orNull(() => DeviceInfo.isBatteryCharging()),
      orNull(() => DeviceInfo.getFreeDiskStorage()),
      orNull(() => DeviceInfo.getTotalDiskCapacity()),
    ]);
  return {
    batteryLevel: knownBatteryLevel(batteryLevel),
    charging,
    freeStorageBytes: knownBytes(freeStorageBytes),
    totalStorageBytes: knownBytes(totalStorageBytes),
  };
};
