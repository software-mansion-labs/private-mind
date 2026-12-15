export const MALI_G615: Partial<GPUAdapterInfo> = {
  vendor: 'arm',
  architecture: 'valhall',
  device: 'Mali-G615 MC6',
  description: 'Mali-G615 MC6',
};

export const ADRENO_750: Partial<GPUAdapterInfo> = {
  vendor: 'qualcomm',
  architecture: 'adreno-7xx',
  device: 'Adreno (TM) 750',
  description: 'Qualcomm Technologies Inc. Adreno Vulkan Driver',
};

export interface BufferWrite {
  buffer: unknown;
  offset: number;
  values: number[];
}

export interface FakeWebGpuOptions {
  info?: Partial<GPUAdapterInfo>;
  adapterMissing?: boolean;
  deviceFails?: boolean;
}

const navigatorOfTestRuntime = (): Navigator => {
  if (!globalThis.navigator) {
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      configurable: true,
      writable: true,
    });
  }
  return globalThis.navigator;
};

export const installFakeWebGpu = ({
  info = ADRENO_750,
  adapterMissing = false,
  deviceFails = false,
}: FakeWebGpuOptions = {}) => {
  const writes: BufferWrite[] = [];
  const errorListeners: ((event: { error: object }) => void)[] = [];
  let loseDevice: (info: {
    reason: string;
    message: string;
  }) => void = () => {};
  const pass = {
    setPipeline: jest.fn(),
    setBindGroup: jest.fn(),
    dispatchWorkgroups: jest.fn(),
    draw: jest.fn(),
    end: jest.fn(),
  };
  const device = {
    lost: new Promise((resolve) => {
      loseDevice = resolve;
    }),
    addEventListener: jest.fn(
      (type: string, listener: (event: { error: object }) => void) => {
        if (type === 'uncapturederror') errorListeners.push(listener);
      }
    ),
    queue: {
      writeBuffer: jest.fn(
        (buffer: unknown, offset: number, data: ArrayLike<number>) => {
          writes.push({ buffer, offset, values: Array.from(data) });
        }
      ),
      submit: jest.fn(),
    },
    createCommandEncoder: jest.fn(() => ({
      beginComputePass: () => pass,
      beginRenderPass: () => pass,
      finish: () => 'commands',
    })),
  };
  const adapter = {
    info,
    requestDevice: jest.fn(async () => {
      if (deviceFails) throw new Error('vkCreateDevice failed');
      return device;
    }),
  };
  const gpu = {
    requestAdapter: jest.fn(async () => (adapterMissing ? null : adapter)),
    getPreferredCanvasFormat: () => 'rgba8unorm',
  };
  Object.defineProperty(navigatorOfTestRuntime(), 'gpu', {
    value: gpu,
    configurable: true,
    writable: true,
  });
  return {
    gpu,
    adapter,
    device,
    pass,
    writes,
    lose: (reason = 'unknown') => loseDevice({ reason, message: 'gone' }),
    raise: (brand: string, message = 'boom') =>
      errorListeners.forEach((listener) =>
        listener({ error: { __brand: brand, message } })
      ),
  };
};

export type FakeWebGpu = ReturnType<typeof installFakeWebGpu>;

export const removeFakeWebGpu = () => {
  Object.defineProperty(navigatorOfTestRuntime(), 'gpu', {
    value: undefined,
    configurable: true,
    writable: true,
  });
};

export const settleAsyncWork = () =>
  new Promise<void>((resolve) => setImmediate(resolve));
