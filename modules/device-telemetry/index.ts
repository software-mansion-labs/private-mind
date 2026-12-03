import { requireOptionalNativeModule } from 'expo';

export type ThermalState = 'nominal' | 'fair' | 'serious' | 'critical';

export interface NativeTelemetrySnapshot {
  thermalState?: string;
  thermalHeadroom?: number | null;
  lowPowerMode?: boolean;
  availableMemoryBytes?: number;
  pssBytes?: number;
  batteryLevel?: number;
}

interface NativeDeviceTelemetry {
  snapshot: () => NativeTelemetrySnapshot;
}

const nativeModule =
  requireOptionalNativeModule<NativeDeviceTelemetry>('DeviceTelemetry');

export const isDeviceTelemetryAvailable = (): boolean => nativeModule !== null;

export const readNativeTelemetry = (): NativeTelemetrySnapshot | null => {
  if (!nativeModule) return null;
  try {
    return nativeModule.snapshot();
  } catch (error) {
    console.warn('Unable to read device telemetry:', error);
    return null;
  }
};
