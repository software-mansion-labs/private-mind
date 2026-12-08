import { act, renderHook } from '@testing-library/react-native';
import { removeFakeWebGpu, settleAsyncWork } from './helpers/fakeWebGpu';

jest.mock('react-native-webgpu', () => {
  const { installFakeWebGpu: install, ADRENO_750: adreno } = jest.requireActual(
    './helpers/fakeWebGpu'
  );
  install({ info: adreno });
  return {};
});

jest.mock('typegpu', () => ({
  __esModule: true,
  default: {
    init: jest.fn(),
    initFromDevice: jest.fn(({ device }: { device: unknown }) => ({ device })),
  },
}));

afterEach(() => {
  removeFakeWebGpu();
});

describe('the switch in a bundle that loads modules on first use', () => {
  it('installs WebGPU itself before asking for an adapter, so a GPU phone is not turned off', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    removeFakeWebGpu();
    const gpuSwitch: typeof import('../components/swarm/gpuRoot') = require('../components/swarm/gpuRoot');

    const hook = renderHook(() => gpuSwitch.useWebGpu());
    await act(settleAsyncWork);

    expect(hook.result.current).toBe('on');
  });
});
