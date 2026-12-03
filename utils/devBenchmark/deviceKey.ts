import type { DeviceSummary } from './types';

const RAM_CLASS_TOLERANCE_GB = 0.15;
const SIMULATOR_SUFFIX = 'simulator';

export const ramClassOf = (ramGB: number): number =>
  Math.ceil(ramGB - RAM_CLASS_TOLERANCE_GB);

export const hardwareModelOf = (
  device: Pick<DeviceSummary, 'name' | 'hardwareModel'>
): string => device.hardwareModel ?? device.name;

export const deviceKeyOf = (
  device: Pick<DeviceSummary, 'name' | 'hardwareModel' | 'ramGB' | 'platform'>,
  simulator: boolean
): string =>
  [
    hardwareModelOf(device),
    `${ramClassOf(device.ramGB)} GB`,
    device.platform,
    ...(simulator ? [SIMULATOR_SUFFIX] : []),
  ].join(' · ');

const LEGACY_DEVICE_KEY = /^(.+) · (\d+(?:\.\d+)?) GB \((\w+)(, simulator)?\)$/;

export const isLegacyDeviceKey = (key: string): boolean =>
  LEGACY_DEVICE_KEY.test(key);

export const migrateDeviceKey = (key: string): string => {
  const match = LEGACY_DEVICE_KEY.exec(key);
  if (!match) return key;
  const [, name, ram, platform, simulator] = match;
  return deviceKeyOf(
    { name: name!, ramGB: Number(ram), platform: platform! },
    !!simulator
  );
};

export const runDeviceKey = (run: {
  deviceKey?: string;
  device: DeviceSummary;
  simulator?: boolean;
}): string => run.deviceKey ?? deviceKeyOf(run.device, run.simulator === true);
