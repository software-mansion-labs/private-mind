import type { ReactElement } from 'react';
import type { FakeWebGpu, FakeWebGpuOptions } from './helpers/fakeWebGpu';
import {
  MALI_G615,
  installFakeWebGpu,
  removeFakeWebGpu,
  settleAsyncWork,
} from './helpers/fakeWebGpu';
import { SILENT_VOICE, withSpeechSway } from '../utils/voiceLevels';

const mockFrames: {
  callback:
    | ((frame: { timestamp: number; timeSinceFirstFrame: number }) => void)
    | null;
  active: boolean;
  pillWidth: number;
} = { callback: null, active: false, pillWidth: 180 };

const mockGpu = {
  prepared: 0,
  release: jest.fn(),
  writePalette: jest.fn(),
  context: {
    configure: jest.fn(),
    getCurrentTexture: () => ({ createView: () => 'view' }),
    present: jest.fn(),
  },
};

const mockThemeState = { dark: true };

jest.unmock('../components/swarm/ParticleSwarm');

jest.setTimeout(30_000);

jest.mock('typegpu', () => {
  const actual = jest.requireActual('typegpu');
  return {
    ...actual,
    __esModule: true,
    default: {
      ...actual.default,
      init: jest.fn(async () => {
        const adapter = await (
          globalThis as { navigator: { gpu: GPU } }
        ).navigator.gpu.requestAdapter();
        const device = await adapter?.requestDevice();
        return { device };
      }),
      initFromDevice: jest.fn(({ device }: { device: unknown }) => ({
        device,
      })),
    },
  };
});

jest.mock('react-native-webgpu', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    installWebGPU: jest.fn(),
    Canvas: ({ ref, ...props }: { ref: unknown }) => {
      React.useImperativeHandle(ref, () => ({
        getContext: () => mockGpu.context,
        getNativeSurface: () => ({ width: 3, clientWidth: 1 }),
      }));
      return React.createElement(
        View,
        props,
        React.createElement(View, { testID: 'webgpu-canvas' })
      );
    },
  };
});

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated'),
  useFrameCallback: (
    callback: (frame: {
      timestamp: number;
      timeSinceFirstFrame: number;
    }) => void
  ) => {
    mockFrames.callback = callback;
    return {
      setActive: (active: boolean) => {
        mockFrames.active = active;
      },
    };
  },
  measure: () => ({ width: mockFrames.pillWidth, height: 56 }),
}));

jest.mock('../context/ThemeContext', () => {
  const colors = jest.requireActual('../styles/colors');
  return {
    useTheme: () => ({
      theme: mockThemeState.dark ? colors.darkTheme : colors.lightTheme,
      isDark: mockThemeState.dark,
    }),
  };
});

const mockPrepared = (root: { device: unknown }) => {
  mockGpu.prepared += 1;
  return {
    device: root.device,
    pipeline: 'pipeline',
    group: 'group',
    frameBuffer: 'frame-buffer',
    release: mockGpu.release,
    writePalette: mockGpu.writePalette,
  };
};

jest.mock('../components/swarm/activity/activityShader', () => ({
  ...jest.requireActual('../components/swarm/activity/activityShader'),
  prepareActivity: (root: { device: unknown }) => mockPrepared(root),
}));

jest.mock('../components/swarm/glowRingShader', () => ({
  ...jest.requireActual('../components/swarm/glowRingShader'),
  prepareGlowRing: (root: { device: unknown }) => mockPrepared(root),
}));

jest.mock('../components/swarm/voiceDomeShader', () => ({
  ...jest.requireActual('../components/swarm/voiceDomeShader'),
  prepareVoiceDome: (root: { device: unknown }) => mockPrepared(root),
}));

jest.mock('../components/swarm/swarmShader', () => ({
  ...jest.requireActual('../components/swarm/swarmShader'),
  prepareSwarm: (root: { device: unknown }) => {
    mockGpu.prepared += 1;
    return {
      device: root.device,
      computePipeline: 'compute',
      renderPipeline: 'render',
      computeGroup: 'compute-group',
      renderGroup: 'render-group',
      clockBuffer: 'clock-buffer',
    };
  },
}));

type Rtl = typeof import('@testing-library/react-native/pure');

interface Loaded {
  rtl: Rtl;
  h: typeof import('react').createElement;
  View: typeof import('react-native').View;
  gpu: FakeWebGpu;
  ActivityAnimation: typeof import('../components/chat-screen/activity/ActivityAnimation').default;
  PillGlowRing: typeof import('../components/chat-screen/read-aloud-pill/PillGlowRing').default;
  VoiceDome: typeof import('../components/swarm/VoiceDome').default;
  ParticleSwarm: typeof import('../components/swarm/ParticleSwarm').default;
}

const loadedRenderers: Rtl[] = [];

const load = (options?: FakeWebGpuOptions): Loaded => {
  const gpu = installFakeWebGpu(options);
  let loaded!: Loaded;
  jest.isolateModules(() => {
    const rtl: Rtl = require('@testing-library/react-native/pure');
    loadedRenderers.push(rtl);
    loaded = {
      rtl,
      h: require('react').createElement,
      View: require('react-native').View,
      gpu,
      ActivityAnimation:
        require('../components/chat-screen/activity/ActivityAnimation').default,
      PillGlowRing:
        require('../components/chat-screen/read-aloud-pill/PillGlowRing')
          .default,
      VoiceDome: require('../components/swarm/VoiceDome').default,
      ParticleSwarm: require('../components/swarm/ParticleSwarm').default,
    };
  });
  return loaded;
};

const settle = async ({ rtl }: Loaded) => {
  for (let i = 0; i < 3; i++) await rtl.act(settleAsyncWork);
};

const runFrames = (startMs: number, count: number, stepMs: number) => {
  for (let i = 0; i < count; i++) {
    if (!mockFrames.active) return;
    mockFrames.callback?.({
      timestamp: startMs + i * stepMs,
      timeSinceFirstFrame: i * stepMs,
    });
  }
};

const float32 = (values: number[]) => Array.from(new Float32Array(values));

const DOME_PALETTE = [
  [111, 231, 255],
  [180, 140, 255],
] as const;

const onFinished = jest.fn();

interface Consumer {
  name: string;
  element: (loaded: Loaded) => ReactElement;
  releasesOnLoss: boolean;
  showsFallback: (rendered: ReturnType<Rtl['render']>) => void;
}

const CONSUMERS: Consumer[] = [
  {
    name: 'activity animation',
    element: ({ h, ActivityAnimation }) =>
      h(ActivityAnimation, { kind: 'build', size: 20, testID: 'indicator' }),
    releasesOnLoss: true,
    showsFallback: (rendered) => {
      expect(rendered.getByTestId('activity-fallback')).toBeTruthy();
      expect(rendered.getByTestId('indicator')).toBeTruthy();
    },
  },
  {
    name: 'read-aloud glow ring',
    element: ({ h, PillGlowRing }) =>
      h(PillGlowRing, {
        mode: 'playing',
        pillRef: { current: null } as never,
        maxPillWidth: 260,
        onReady: jest.fn(),
      }),
    releasesOnLoss: true,
    showsFallback: (rendered) => {
      expect(rendered.queryByTestId('read-aloud-control-glow-ring')).toBeNull();
    },
  },
  {
    name: 'voice dome',
    element: ({ h, VoiceDome }) =>
      h(VoiceDome, {
        phase: 'listening',
        sampleRate: 16000,
        chunkSeconds: 0.5,
        cornerRadius: 24,
        maxHeight: 28,
        palette: DOME_PALETTE,
      }),
    releasesOnLoss: false,
    showsFallback: (rendered) => {
      expect(rendered.getByTestId('voice-dome-fallback')).toBeTruthy();
    },
  },
  {
    name: 'new-chat particle swarm',
    element: ({ h, ParticleSwarm }) =>
      h(ParticleSwarm, {
        look: {
          width: 390,
          height: 570,
          centerX: 195,
          centerY: 285,
          radius: 95,
          dotSize: 1.7,
          drift: 36,
          backAlpha: 0.2,
          backColor: [0.66, 0.73, 0.95],
          frontColor: [0.239, 0.38, 0.839],
          highlightColor: [0.118, 0.247, 0.706],
          additive: false,
          text: null,
        },
        durationSeconds: 2,
        playing: true,
        onFinished,
      }),
    releasesOnLoss: false,
    showsFallback: () => {
      expect(onFinished).toHaveBeenCalledTimes(1);
    },
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockGpu.prepared = 0;
  mockFrames.callback = null;
  mockFrames.active = false;
  mockFrames.pillWidth = 180;
  mockThemeState.dark = true;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  loadedRenderers.splice(0).forEach((rtl) => rtl.cleanup());
  removeFakeWebGpu();
  jest.restoreAllMocks();
});

describe.each(CONSUMERS)(
  '$name',
  ({ element, releasesOnLoss, showsFallback }) => {
    it('draws on the GPU on a non-Mali phone', async () => {
      const loaded = load();
      const rendered = loaded.rtl.render(element(loaded));
      await settle(loaded);
      expect(rendered.getByTestId('webgpu-canvas')).toBeTruthy();
      expect(mockGpu.prepared).toBe(1);
      expect(mockFrames.active).toBe(true);
    });

    it('mounts no canvas before the GPU check has answered', () => {
      const loaded = load({ info: MALI_G615 });
      const rendered = loaded.rtl.render(element(loaded));
      expect(rendered.queryByTestId('webgpu-canvas')).toBeNull();
    });

    it('shows the fallback and touches no GPU on a Mali phone', async () => {
      const loaded = load({ info: MALI_G615 });
      const rendered = loaded.rtl.render(element(loaded));
      await settle(loaded);
      expect(rendered.queryByTestId('webgpu-canvas')).toBeNull();
      showsFallback(rendered);
      expect(loaded.gpu.adapter.requestDevice).not.toHaveBeenCalled();
      expect(mockGpu.prepared).toBe(0);
      expect(mockGpu.context.configure).not.toHaveBeenCalled();
      expect(loaded.gpu.device.queue.writeBuffer).not.toHaveBeenCalled();
    });

    it('shows the fallback when the GPU device cannot be created', async () => {
      const loaded = load({ deviceFails: true });
      const rendered = loaded.rtl.render(element(loaded));
      await settle(loaded);
      expect(rendered.queryByTestId('webgpu-canvas')).toBeNull();
      showsFallback(rendered);
      expect(mockGpu.prepared).toBe(0);
    });

    it('falls back and stops drawing when the device is lost mid-session', async () => {
      const loaded = load();
      const rendered = loaded.rtl.render(element(loaded));
      await settle(loaded);
      expect(rendered.getByTestId('webgpu-canvas')).toBeTruthy();
      expect(onFinished).not.toHaveBeenCalled();

      loaded.gpu.lose();
      await settle(loaded);

      expect(rendered.queryByTestId('webgpu-canvas')).toBeNull();
      showsFallback(rendered);
      expect(mockFrames.active).toBe(false);
      if (releasesOnLoss) expect(mockGpu.release).toHaveBeenCalledTimes(1);
    });

    it('keeps later mounts on the fallback once the device was lost', async () => {
      const loaded = load();
      const mountedAs = (key: string) =>
        loaded.h(
          loaded.View,
          null,
          loaded.h(loaded.View, { key }, element(loaded))
        );
      const rendered = loaded.rtl.render(mountedAs('first'));
      await settle(loaded);
      loaded.gpu.lose();
      await settle(loaded);
      onFinished.mockClear();

      rendered.rerender(mountedAs('second'));
      await settle(loaded);
      expect(rendered.queryByTestId('webgpu-canvas')).toBeNull();
      showsFallback(rendered);
      expect(loaded.gpu.adapter.requestDevice).toHaveBeenCalledTimes(1);
      expect(mockGpu.prepared).toBe(1);
    });
  }
);

describe('voice dome fallback', () => {
  it('still takes the microphone chunks the speech input pushes', async () => {
    const loaded = load({ info: MALI_G615 });
    const ref = {
      current: null as { pushChunk: (s: number[]) => void } | null,
    };
    loaded.rtl.render(
      loaded.h(loaded.VoiceDome, {
        ref,
        phase: 'listening',
        sampleRate: 16000,
        chunkSeconds: 0.5,
        cornerRadius: 24,
        maxHeight: 28,
        palette: DOME_PALETTE,
      })
    );
    await settle(loaded);
    expect(ref.current).not.toBeNull();
    expect(() =>
      ref.current?.pushChunk(Array.from({ length: 800 }, (_, i) => Math.sin(i)))
    ).not.toThrow();
  });
});

describe('uniform writes on a non-Mali phone', () => {
  it('activity animation writes its whole frame every drawn frame, as before', async () => {
    const loaded = load();
    loaded.rtl.render(
      loaded.h(loaded.ActivityAnimation, { kind: 'hop', size: 20 })
    );
    await settle(loaded);
    runFrames(1000, 1, 0);
    runFrames(1010, 1, 0);
    mockFrames.callback?.({ timestamp: 1040, timeSinceFirstFrame: 40 });

    const frame = (time: number) =>
      float32([
        157 / 255,
        178 / 255,
        1,
        1,
        61 / 255,
        97 / 255,
        214 / 255,
        1,
        20,
        time,
        3,
        1,
      ]);
    expect(loaded.gpu.writes).toEqual([
      { buffer: 'frame-buffer', offset: 0, values: frame(0.6) },
      { buffer: 'frame-buffer', offset: 0, values: frame(0.64) },
    ]);
    expect(loaded.gpu.device.queue.submit).toHaveBeenCalledTimes(2);
  });

  it('particle swarm writes its clock every frame until it finishes, as before', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    const loaded = load();
    loaded.rtl.render(CONSUMERS[3].element(loaded));
    await settle(loaded);
    runFrames(1000, 1, 0);
    runFrames(1100, 1, 0);
    runFrames(3200, 1, 0);

    expect(loaded.gpu.writes).toEqual([
      { buffer: 'clock-buffer', offset: 0, values: float32([0, 0, 3]) },
      {
        buffer: 'clock-buffer',
        offset: 0,
        values: float32([0.1, 0.05, 3.05]),
      },
    ]);
    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it('voice dome writes its frame every drawn frame, as before', async () => {
    const loaded = load();
    const rendered = loaded.rtl.render(CONSUMERS[2].element(loaded));
    await settle(loaded);
    const [laidOutView] = rendered.UNSAFE_root.findAll(
      (node) => typeof node.props.onLayout === 'function'
    );
    loaded.rtl.fireEvent(laidOutView, 'layout', {
      nativeEvent: { layout: { width: 300, height: 80 } },
    });
    runFrames(1000, 2, 20);

    const frame = (clock: number) => {
      const shown = withSpeechSway(SILENT_VOICE, clock);
      return float32([
        300,
        80,
        clock,
        3,
        shown.level,
        shown.low,
        shown.mid,
        shown.high,
        clock,
        0,
        0,
        0,
        24,
        28,
      ]);
    };
    expect(loaded.gpu.writes).toEqual([
      { buffer: 'frame-buffer', offset: 0, values: frame(0) },
      { buffer: 'frame-buffer', offset: 0, values: frame(0.02) },
    ]);
  });

  it('voice dome does not rewrite the palette it was built with', async () => {
    const loaded = load();
    const rendered = loaded.rtl.render(CONSUMERS[2].element(loaded));
    await settle(loaded);
    expect(mockGpu.writePalette).not.toHaveBeenCalled();

    const cancelled = [[229, 72, 77]] as const;
    rendered.rerender(
      loaded.h(loaded.VoiceDome, {
        phase: 'listening',
        sampleRate: 16000,
        chunkSeconds: 0.5,
        cornerRadius: 24,
        maxHeight: 28,
        palette: cancelled,
      })
    );
    expect(mockGpu.writePalette).toHaveBeenCalledTimes(1);
    expect(mockGpu.writePalette).toHaveBeenCalledWith(cancelled);
  });

  const renderRing = async (mode: string) => {
    const loaded = load();
    const ring = (ringMode: string) =>
      loaded.h(loaded.PillGlowRing, {
        mode: ringMode as never,
        pillRef: { current: null } as never,
        maxPillWidth: 260,
        onReady: jest.fn(),
      });
    const rendered = loaded.rtl.render(ring(mode));
    await settle(loaded);
    loaded.rtl.fireEvent(
      rendered.getByTestId('read-aloud-control-glow-ring'),
      'layout',
      { nativeEvent: { layout: { width: 288, height: 84 } } }
    );
    return { loaded, rendered, ring };
  };

  it('read-aloud ring writes every frame while it spins, as before', async () => {
    const { loaded } = await renderRing('playing');
    runFrames(1000, 10, 20);
    expect(loaded.gpu.writes).toHaveLength(10);
    const spins = loaded.gpu.writes.map(({ values }) => values[6]);
    expect(new Set(spins).size).toBe(10);
    expect(loaded.gpu.writes[0].values.slice(0, 3)).toEqual([288, 84, 180]);
  });

  it('read-aloud ring stops writing once a paused ring has settled', async () => {
    const { loaded } = await renderRing('paused');
    runFrames(1000, 150, 20);
    const settledAt = loaded.gpu.writes.length;
    const last = loaded.gpu.writes[settledAt - 1].values;
    expect(last.slice(7, 10)).toEqual([1, 1, 1]);

    runFrames(4000, 150, 20);
    expect(loaded.gpu.writes).toHaveLength(settledAt);
    expect(loaded.gpu.device.queue.submit).toHaveBeenCalledTimes(settledAt);
  });

  it('read-aloud ring redraws a settled ring when the pill changes width', async () => {
    const { loaded } = await renderRing('paused');
    runFrames(1000, 150, 20);
    const settledAt = loaded.gpu.writes.length;

    mockFrames.pillWidth = 220;
    runFrames(4000, 30, 20);
    expect(loaded.gpu.writes).toHaveLength(settledAt + 1);
    expect(loaded.gpu.writes[settledAt].values[2]).toBe(220);
  });

  it('read-aloud ring does not rewrite the palette it was built with', async () => {
    const { rendered, ring } = await renderRing('paused');
    expect(mockGpu.writePalette).not.toHaveBeenCalled();

    mockThemeState.dark = false;
    rendered.rerender(ring('paused'));
    expect(mockGpu.writePalette).toHaveBeenCalledTimes(1);
  });
});
