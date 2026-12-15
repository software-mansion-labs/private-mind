import fs from 'fs';
import path from 'path';
import {
  ADRENO_750,
  MALI_G615,
  installFakeWebGpu,
  removeFakeWebGpu,
  settleAsyncWork,
  type FakeWebGpuOptions,
} from './helpers/fakeWebGpu';

jest.mock('react-native-webgpu');

jest.mock('typegpu', () => ({
  __esModule: true,
  default: {
    init: jest.fn(),
    initFromDevice: jest.fn(({ device }: { device: unknown }) => ({ device })),
  },
}));

type Switch = typeof import('../components/swarm/gpuRoot');

const mountedRenderers: { cleanup: () => void }[] = [];

const loadSwitch = (options?: FakeWebGpuOptions) => {
  const gpu = installFakeWebGpu(options);
  let gpuSwitch!: Switch;
  let tgpu!: { init: jest.Mock; initFromDevice: jest.Mock };
  let rtl!: typeof import('@testing-library/react-native/pure');
  jest.isolateModules(() => {
    gpuSwitch = require('../components/swarm/gpuRoot');
    tgpu = require('typegpu').default;
    rtl = require('@testing-library/react-native/pure');
    mountedRenderers.push(rtl);
  });
  return { gpu, gpuSwitch, tgpu, rtl };
};

const stateAfterStart = async ({
  gpuSwitch,
  rtl,
}: ReturnType<typeof loadSwitch>) => {
  const hook = rtl.renderHook(() => gpuSwitch.useWebGpu());
  await rtl.act(settleAsyncWork);
  return hook;
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  mountedRenderers.splice(0).forEach((rtl) => rtl.cleanup());
  removeFakeWebGpu();
  jest.restoreAllMocks();
});

describe('isArmMaliGpu', () => {
  it.each([
    ['the Dawn vendor name', { vendor: 'arm' }],
    ['an upper-case vendor', { vendor: 'ARM' }],
    ['a vendor with a company suffix', { vendor: 'Arm Ltd.' }],
    ['a Valhall architecture', { architecture: 'valhall' }],
    ['a Bifrost architecture', { architecture: 'bifrost' }],
    ['a Midgard architecture', { architecture: 'midgard' }],
    ['a Mali device name', { device: 'Mali-G615 MC6' }],
    ['a Mali driver description', { description: 'ARM Mali Vulkan driver' }],
    ['an Immortalis device name', { device: 'Immortalis-G720 MC12' }],
    ['the POCO X6 Pro adapter', MALI_G615],
  ])('recognises %s', (_label, info) => {
    const { isArmMaliGpu } = jest.requireActual<Switch>(
      '../components/swarm/gpuRoot'
    );
    expect(isArmMaliGpu(info)).toBe(true);
  });

  it.each([
    ['Adreno on a Snapdragon S24', ADRENO_750],
    [
      'PowerVR on a Pixel 10',
      {
        vendor: 'img-tec',
        architecture: '',
        device: 'PowerVR D-Series DXT-48-1536',
        description: 'PowerVR Rogue Vulkan driver',
      },
    ],
    [
      'Xclipse on an Exynos S24',
      {
        vendor: 'samsung',
        architecture: 'rdna-3',
        device: 'Samsung Xclipse 940',
        description: '',
      },
    ],
    [
      'an Apple GPU',
      {
        vendor: 'apple',
        architecture: 'common-3',
        device: '',
        description: 'Apple A19',
      },
    ],
    [
      'the emulator',
      { vendor: 'google', architecture: 'swiftshader', device: '' },
    ],
    ['an arm64 build string', { description: 'driver built for arm64-v8a' }],
    ['an empty adapter info', {}],
  ])('leaves %s on', (_label, info) => {
    const { isArmMaliGpu } = jest.requireActual<Switch>(
      '../components/swarm/gpuRoot'
    );
    expect(isArmMaliGpu(info)).toBe(false);
  });
});

describe('WebGPU switch', () => {
  it('turns on and builds the root from the requested device on a non-Mali GPU', async () => {
    const loaded = loadSwitch();
    const hook = await stateAfterStart(loaded);
    expect(hook.result.current).toBe('on');
    const root = await loaded.gpuSwitch.getGpuRoot();
    expect(root).toEqual({ device: loaded.gpu.device });
    expect(loaded.tgpu.initFromDevice).toHaveBeenCalledWith({
      device: loaded.gpu.device,
    });
  });

  it('opens one device for every consumer', async () => {
    const loaded = loadSwitch();
    const [first, second] = await Promise.all([
      loaded.gpuSwitch.getGpuRoot(),
      loaded.gpuSwitch.getGpuRoot(),
    ]);
    expect(second).toBe(first);
    expect(loaded.gpu.gpu.requestAdapter).toHaveBeenCalledTimes(1);
    expect(loaded.gpu.adapter.requestDevice).toHaveBeenCalledTimes(1);
  });

  it('stays off on a Mali GPU without ever creating a device', async () => {
    const loaded = loadSwitch({ info: MALI_G615 });
    const hook = await stateAfterStart(loaded);
    expect(hook.result.current).toBe('off');
    expect(console.warn).toHaveBeenCalledWith(
      'WebGPU turned off: could not start',
      expect.objectContaining({ message: expect.stringMatching(/Mali/) })
    );
    await expect(loaded.gpuSwitch.getGpuRoot()).rejects.toThrow();
    expect(loaded.gpu.adapter.requestDevice).not.toHaveBeenCalled();
    expect(loaded.tgpu.initFromDevice).not.toHaveBeenCalled();
    expect(loaded.tgpu.init).not.toHaveBeenCalled();
  });

  it.each<[string, FakeWebGpuOptions]>([
    ['the device cannot be created', { deviceFails: true }],
    ['there is no adapter', { adapterMissing: true }],
  ])('turns off when %s', async (_label, options) => {
    const loaded = loadSwitch(options);
    const hook = await stateAfterStart(loaded);
    expect(hook.result.current).toBe('off');
    expect(loaded.tgpu.initFromDevice).not.toHaveBeenCalled();
  });

  it('turns off when WebGPU is not installed at all', async () => {
    const loaded = loadSwitch();
    removeFakeWebGpu();
    const hook = await stateAfterStart(loaded);
    expect(hook.result.current).toBe('off');
  });

  it('does not retry a failed start', async () => {
    const loaded = loadSwitch({ deviceFails: true });
    await stateAfterStart(loaded);
    await expect(loaded.gpuSwitch.getGpuRoot()).rejects.toThrow();
    await expect(loaded.gpuSwitch.getGpuRoot()).rejects.toThrow();
    expect(loaded.gpu.adapter.requestDevice).toHaveBeenCalledTimes(1);
  });

  it('turns off for the rest of the session when the device is lost', async () => {
    const loaded = loadSwitch();
    const hook = await stateAfterStart(loaded);
    expect(hook.result.current).toBe('on');
    await loaded.rtl.act(async () => {
      loaded.gpu.lose();
      await settleAsyncWork();
    });
    expect(hook.result.current).toBe('off');
    await expect(loaded.gpuSwitch.getGpuRoot()).rejects.toThrow();
    expect(loaded.gpu.gpu.requestAdapter).toHaveBeenCalledTimes(1);
  });

  it.each(['GPUInternalError', 'GPUOutOfMemoryError'])(
    'turns off on an uncaptured %s',
    async (brand) => {
      const loaded = loadSwitch();
      const hook = await stateAfterStart(loaded);
      await loaded.rtl.act(async () => loaded.gpu.raise(brand));
      expect(hook.result.current).toBe('off');
    }
  );

  it('stays on after an uncaptured validation error', async () => {
    const loaded = loadSwitch();
    const hook = await stateAfterStart(loaded);
    await loaded.rtl.act(async () => loaded.gpu.raise('GPUValidationError'));
    expect(hook.result.current).toBe('on');
  });

  it('tells every mounted consumer when it turns off', async () => {
    const loaded = loadSwitch();
    const hook = loaded.rtl.renderHook(() => [
      loaded.gpuSwitch.useWebGpu(),
      loaded.gpuSwitch.useWebGpu(),
    ]);
    await loaded.rtl.act(settleAsyncWork);
    expect(hook.result.current).toEqual(['on', 'on']);
    await loaded.rtl.act(async () => loaded.gpu.raise('GPUInternalError'));
    expect(hook.result.current).toEqual(['off', 'off']);
  });
});

const SOURCE_DIRS = [
  'app',
  'components',
  'context',
  'hooks',
  'modules',
  'store',
  'utils',
];
const GPU_ENTRY_POINTS =
  /from 'react-native-webgpu'|navigator\.gpu|tgpu\.init|getGpuRoot\(/;
const SWITCH_MODULE = path.join('components', 'swarm', 'gpuRoot.ts');

const sourceFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });

describe('WebGPU consumers', () => {
  const root = path.join(__dirname, '..');
  const gpuFiles = SOURCE_DIRS.flatMap((dir) =>
    sourceFiles(path.join(root, dir))
  )
    .map((file) => path.relative(root, file))
    .filter((file) => file !== SWITCH_MODULE)
    .filter((file) =>
      GPU_ENTRY_POINTS.test(fs.readFileSync(path.join(root, file), 'utf8'))
    );

  it('are the ones the switch was written for', () => {
    expect(gpuFiles).toEqual(
      expect.arrayContaining([
        path.join(
          'components',
          'chat-screen',
          'activity',
          'ActivityAnimation.tsx'
        ),
        path.join(
          'components',
          'chat-screen',
          'read-aloud-pill',
          'PillGlowRing.tsx'
        ),
        path.join('components', 'swarm', 'ParticleSwarm.tsx'),
        path.join('components', 'swarm', 'VoiceDome.tsx'),
      ])
    );
  });

  it('reach the GPU only behind the switch', () => {
    const ungated = gpuFiles.filter(
      (file) =>
        !fs.readFileSync(path.join(root, file), 'utf8').includes('useWebGpu()')
    );
    expect(ungated).toEqual([]);
  });
});
