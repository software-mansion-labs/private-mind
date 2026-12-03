import {
  readNativeTelemetry,
  type NativeTelemetrySnapshot,
  type ThermalState,
} from '../../modules/device-telemetry';

export type { ThermalState };

export interface DeviceTelemetry {
  thermalState: ThermalState | null;
  lowPowerMode: boolean | null;
  availableMemoryBytes: number | null;
  batteryLevel: number | null;
}

export interface TelemetryStamp extends DeviceTelemetry {
  at: string;
  label: string;
}

const THERMAL_STATES: readonly string[] = [
  'nominal',
  'fair',
  'serious',
  'critical',
];
const THERMAL_RANK: Record<ThermalState, number> = {
  nominal: 0,
  fair: 1,
  serious: 2,
  critical: 3,
};

export const COOL_DOWN_TIMEOUT_MS = 5 * 60_000;
export const COOL_DOWN_POLL_MS = 10_000;

const finiteOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null;

export const telemetryFrom = (
  native: NativeTelemetrySnapshot | null
): DeviceTelemetry | null => {
  if (!native) return null;
  const thermal = native.thermalState;
  return {
    thermalState:
      typeof thermal === 'string' && THERMAL_STATES.includes(thermal)
        ? (thermal as ThermalState)
        : null,
    lowPowerMode:
      typeof native.lowPowerMode === 'boolean' ? native.lowPowerMode : null,
    availableMemoryBytes: finiteOrNull(native.availableMemoryBytes),
    batteryLevel: finiteOrNull(native.batteryLevel),
  };
};

export const readDeviceTelemetry = (): DeviceTelemetry | null =>
  telemetryFrom(readNativeTelemetry());

export const stampTelemetry = (
  label: string,
  read: () => DeviceTelemetry | null = readDeviceTelemetry
): TelemetryStamp | null => {
  const telemetry = read();
  return telemetry
    ? { ...telemetry, at: new Date().toISOString(), label }
    : null;
};

export const isCooledDown = (telemetry: DeviceTelemetry | null): boolean =>
  telemetry?.thermalState != null && THERMAL_RANK[telemetry.thermalState] === 0;

export const waitForCoolDown = async ({
  read = readDeviceTelemetry,
  sleep,
  now = Date.now,
  timeoutMs = COOL_DOWN_TIMEOUT_MS,
  pollMs = COOL_DOWN_POLL_MS,
}: {
  read?: () => DeviceTelemetry | null;
  sleep: (ms: number) => Promise<void>;
  now?: () => number;
  timeoutMs?: number;
  pollMs?: number;
}): Promise<'skipped' | 'cool' | 'timeout'> => {
  const first = read();
  if (!first || first.thermalState === null) return 'skipped';
  const deadline = now() + timeoutMs;
  while (!isCooledDown(read())) {
    if (now() >= deadline) return 'timeout';
    await sleep(pollMs);
  }
  return 'cool';
};

export const lowestAvailableMemory = (
  stamps: Array<TelemetryStamp | null>
): number | null => {
  const values = stamps.flatMap((stamp) =>
    stamp?.availableMemoryBytes == null ? [] : [stamp.availableMemoryBytes]
  );
  return values.length ? Math.min(...values) : null;
};
