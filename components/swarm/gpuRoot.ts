import 'react-native-webgpu';
import { useEffect, useSyncExternalStore } from 'react';
import tgpu, { type TgpuRoot } from 'typegpu';

export type WebGpuState = 'unknown' | 'on' | 'off';

type AdapterIdentity = Partial<
  Pick<GPUAdapterInfo, 'vendor' | 'architecture' | 'device' | 'description'>
>;

const ARM_VENDOR = /\barm\b/i;
const ARM_GPU_NAME = /mali|immortalis|midgard|bifrost|valhall/i;
const VALIDATION_ERROR_BRAND = 'GPUValidationError';

export const isArmMaliGpu = ({
  vendor,
  architecture,
  device,
  description,
}: AdapterIdentity) =>
  ARM_VENDOR.test(vendor ?? '') ||
  [vendor, architecture, device, description].some((field) =>
    ARM_GPU_NAME.test(field ?? '')
  );

class WebGpuUnavailable extends Error {}

let state: WebGpuState = 'unknown';
let sharedRoot: Promise<TgpuRoot> | null = null;
const listeners = new Set<() => void>();

const settle = (next: Exclude<WebGpuState, 'unknown'>) => {
  if (state === 'off' || state === next) return;
  state = next;
  listeners.forEach((listener) => listener());
};

const turnOff = (reason: string, detail?: unknown) => {
  if (state === 'off') return;
  console.warn(`WebGPU turned off: ${reason}`, detail ?? '');
  settle('off');
};

const isValidationError = (error: GPUError) =>
  (error as { __brand?: string }).__brand === VALIDATION_ERROR_BRAND;

const watchDevice = (device: GPUDevice) => {
  device.lost.then((info) =>
    turnOff(`device lost (${info.reason})`, info.message)
  );
  device.addEventListener('uncapturederror', (event) => {
    if (isValidationError(event.error)) {
      console.warn('WebGPU validation error', event.error.message);
      return;
    }
    turnOff('uncaptured GPU error', event.error.message);
  });
};

const openRoot = async () => {
  if (!navigator.gpu) throw new WebGpuUnavailable('WebGPU is not installed');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new WebGpuUnavailable('No GPU adapter');
  if (isArmMaliGpu(adapter.info)) {
    throw new WebGpuUnavailable(
      `Arm Mali GPU (${adapter.info.device || adapter.info.architecture})`
    );
  }
  const device = await adapter.requestDevice();
  watchDevice(device);
  return tgpu.initFromDevice({ device });
};

export const getGpuRoot = (): Promise<TgpuRoot> => {
  if (state === 'off') {
    return Promise.reject(new WebGpuUnavailable('WebGPU is turned off'));
  }
  sharedRoot ??= openRoot().then(
    (root) => {
      settle('on');
      return root;
    },
    (error: unknown) => {
      turnOff('could not start', error);
      throw error;
    }
  );
  return sharedRoot;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const currentState = () => state;

const ignoreStartFailure = () => {};

export const useWebGpu = () => {
  const webGpu = useSyncExternalStore(subscribe, currentState);
  useEffect(() => {
    getGpuRoot().catch(ignoreStartFailure);
  }, []);
  return webGpu;
};
