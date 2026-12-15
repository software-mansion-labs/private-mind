import React, { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, {
  measure,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  type AnimatedRef,
} from 'react-native-reanimated';
import { Canvas, installWebGPU, type CanvasRef } from 'react-native-webgpu';
import { useTheme } from '../../../context/ThemeContext';
import { isDarkTheme } from '../../../styles/colors';
import { getGpuRoot, useWebGpu } from '../../swarm/gpuRoot';
import {
  GLOW_RING_FRAME_FLOATS,
  prepareGlowRing,
  type GlowRingPalette,
} from '../../swarm/glowRingShader';
import { PILL_HEIGHT, type RingMode } from './pillPhases';
import { SPEAKER_WAVES_CENTER } from './PillSpeaker';

const MARGIN = 14;
const MS_PER_SECOND = 1000;
const FRAME_INTERVAL_MS = MS_PER_SECOND / 60 - 2;
const SETTLED_REDRAW_MS = 500;
const LONGEST_FRAME_SECONDS = 0.05;
const EASE_SECONDS = 0.25;
const SETTLED_BELOW = 0.002;
const BREATH_SECONDS = 2.4;
const BREATH_DEPTH = 0.64;
const COMET_TAIL = 0.3;

interface Look {
  lapsPerSecond: number;
  fullness: number;
  grey: number;
  strength: number;
  halo: number;
  breathe: number;
  emit: number;
}

const LOOKS: Record<RingMode, Look> = {
  hidden: {
    lapsPerSecond: 0,
    fullness: 1,
    grey: 0,
    strength: 0,
    halo: 0,
    breathe: 0,
    emit: 0,
  },
  loading: {
    lapsPerSecond: 1 / 1.4,
    fullness: 0,
    grey: 0,
    strength: 1,
    halo: 0.25,
    breathe: 0,
    emit: 0,
  },
  playing: {
    lapsPerSecond: 1 / 4,
    fullness: 1,
    grey: 0,
    strength: 1,
    halo: 0.5,
    breathe: 1,
    emit: 1,
  },
  paused: {
    lapsPerSecond: 0,
    fullness: 1,
    grey: 1,
    strength: 1,
    halo: 0,
    breathe: 0,
    emit: 0,
  },
  finished: {
    lapsPerSecond: 0,
    fullness: 1,
    grey: 0,
    strength: 0.45,
    halo: 0,
    breathe: 0,
    emit: 0,
  },
};

const STILL_LOADING: Look = {
  ...LOOKS.playing,
  lapsPerSecond: 0,
  strength: 0.6,
  halo: 0,
  breathe: 0,
  emit: 0,
};

const stillLookOf = (mode: RingMode): Look =>
  mode === 'loading'
    ? STILL_LOADING
    : { ...LOOKS[mode], lapsPerSecond: 0, breathe: 0, emit: 0 };

const PALETTE_ON_LIGHT: GlowRingPalette = [
  [61, 97, 214, 1],
  [76, 91, 224, 1],
  [139, 124, 240, 1],
  [2, 15, 60, 0.18],
];

const PALETTE_ON_DARK: GlowRingPalette = [
  [143, 168, 255, 1],
  [157, 140, 255, 1],
  [180, 140, 255, 1],
  [255, 255, 255, 0.22],
];

const frameValues = new Float32Array(GLOW_RING_FRAME_FLOATS);
const EMIT_CLOCK_SLOT = 15;

type Built = ReturnType<typeof prepareGlowRing> & {
  context: NonNullable<ReturnType<CanvasRef['getContext']>>;
  format: GPUTextureFormat;
  pixelScale: number;
};

interface Props {
  mode: RingMode;
  pillRef: AnimatedRef<Reanimated.View>;
  maxPillWidth: number;
  onReady: () => void;
}

const GpuPillGlowRing = ({ mode, pillRef, maxPillWidth, onReady }: Props) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const palette = isDarkTheme(theme) ? PALETTE_ON_DARK : PALETTE_ON_LIGHT;
  const writtenPalette = useRef(palette);
  const canvasRef = useRef<CanvasRef>(null);
  const [built, setBuilt] = useState<Built | null>(null);
  const canvasWidth = maxPillWidth + 2 * MARGIN;

  useEffect(() => {
    let cancelled = false;
    let release: (() => void) | undefined;
    (async () => {
      try {
        const root = await getGpuRoot();
        if (cancelled) return;
        const canvas = canvasRef.current;
        const context = canvas?.getContext('webgpu');
        const surface = canvas?.getNativeSurface();
        if (!context || !surface) return;
        const format = navigator.gpu.getPreferredCanvasFormat();
        const ring = prepareGlowRing(root, format, writtenPalette.current);
        release = ring.release;
        setBuilt({
          ...ring,
          context,
          format,
          pixelScale: surface.width / surface.clientWidth,
        });
      } catch (error) {
        console.warn('Read-aloud glow ring could not start', error);
      }
    })();
    return () => {
      cancelled = true;
      release?.();
    };
  }, []);

  useEffect(() => {
    if (!built || palette === writtenPalette.current) return;
    built.writePalette(palette);
    writtenPalette.current = palette;
  }, [built, palette]);

  useEffect(() => {
    if (built) onReady();
  }, [built, onReady]);

  const look = useSharedValue<Look>(LOOKS[mode]);
  useEffect(() => {
    look.set(reducedMotion ? stillLookOf(mode) : LOOKS[mode]);
  }, [look, mode, reducedMotion]);

  const shown = useSharedValue<Look>(LOOKS.hidden);
  const spin = useSharedValue(0);
  const clock = useSharedValue(0);
  const lastDrawnAt = useSharedValue<number | null>(null);
  const drawnValues = useSharedValue<number[] | null>(null);
  const laidOut = useSharedValue(false);
  const pillWidth = useSharedValue(0);

  const frameCallback = useFrameCallback((frame) => {
    'worklet';
    if (!built) return;
    const now = frame.timestamp;
    const previous = lastDrawnAt.get();
    if (previous !== null && now - previous < FRAME_INTERVAL_MS) return;

    const target = look.get();
    const was = shown.get();
    const settled =
      Math.abs(was.fullness - target.fullness) < SETTLED_BELOW &&
      Math.abs(was.grey - target.grey) < SETTLED_BELOW &&
      Math.abs(was.strength - target.strength) < SETTLED_BELOW &&
      Math.abs(was.halo - target.halo) < SETTLED_BELOW &&
      Math.abs(was.breathe - target.breathe) < SETTLED_BELOW &&
      Math.abs(was.emit - target.emit) < SETTLED_BELOW &&
      was.lapsPerSecond === 0 &&
      target.lapsPerSecond === 0;
    const hiding = target.strength === 0;
    if (
      settled &&
      previous !== null &&
      (hiding || now - previous < SETTLED_REDRAW_MS)
    ) {
      return;
    }

    if (!hiding) {
      if (!laidOut.get()) return;
      const pill = measure(pillRef);
      if (!pill) return;
      pillWidth.set(pill.width);
    }
    if (pillWidth.get() === 0) return;

    if (previous === null) {
      installWebGPU();
      built.context.configure({
        device: built.device,
        format: built.format,
        alphaMode: 'premultiplied',
      });
    }
    lastDrawnAt.set(now);

    const dt =
      previous === null
        ? 0
        : Math.min(LONGEST_FRAME_SECONDS, (now - previous) / MS_PER_SECOND);
    const k = 1 - Math.exp(-dt / EASE_SECONDS);
    const toward = (from: number, to: number) =>
      Math.abs(to - from) < SETTLED_BELOW ? to : from + (to - from) * k;
    const next: Look = {
      lapsPerSecond:
        target.lapsPerSecond === 0 && was.lapsPerSecond < SETTLED_BELOW
          ? 0
          : toward(was.lapsPerSecond, target.lapsPerSecond),
      fullness: toward(was.fullness, target.fullness),
      grey: toward(was.grey, target.grey),
      strength: toward(was.strength, target.strength),
      halo: toward(was.halo, target.halo),
      breathe: toward(was.breathe, target.breathe),
      emit: toward(was.emit, target.emit),
    };
    shown.set(next);
    spin.set((spin.get() + next.lapsPerSecond * dt) % 1);
    clock.set(clock.get() + dt);

    const breath =
      0.5 + 0.5 * Math.cos((2 * Math.PI * clock.get()) / BREATH_SECONDS);
    const halo = next.halo * (1 - next.breathe * BREATH_DEPTH * breath);

    frameValues[0] = canvasWidth;
    frameValues[1] = PILL_HEIGHT + 2 * MARGIN;
    frameValues[2] = pillWidth.get();
    frameValues[3] = PILL_HEIGHT;
    frameValues[4] = MARGIN;
    frameValues[5] = built.pixelScale;
    frameValues[6] = spin.get();
    frameValues[7] = next.fullness;
    frameValues[8] = next.grey;
    frameValues[9] = next.strength;
    frameValues[10] = halo;
    frameValues[11] = COMET_TAIL;
    frameValues[12] = SPEAKER_WAVES_CENTER.x;
    frameValues[13] = SPEAKER_WAVES_CENTER.y;
    frameValues[14] = next.emit;
    frameValues[EMIT_CLOCK_SLOT] = clock.get();
    const drawn = drawnValues.get();
    let onScreenAlready = drawn !== null && next.emit === 0;
    for (let i = 0; onScreenAlready && i < EMIT_CLOCK_SLOT; i++) {
      onScreenAlready = drawn?.[i] === frameValues[i];
    }
    if (onScreenAlready) return;
    drawnValues.set(Array.from(frameValues));
    built.device.queue.writeBuffer(built.frameBuffer, 0, frameValues);

    const encoder = built.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: built.context.getCurrentTexture().createView(),
          clearValue: [0, 0, 0, 0],
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    pass.setPipeline(built.pipeline);
    pass.setBindGroup(0, built.group);
    pass.draw(3);
    pass.end();
    built.device.queue.submit([encoder.finish()]);
    built.context.present();
  }, false);

  const { setActive } = frameCallback;
  useEffect(() => {
    lastDrawnAt.set(null);
    drawnValues.set(null);
    setActive(built !== null);
    return () => setActive(false);
  }, [built, drawnValues, lastDrawnAt, setActive]);

  return (
    <View
      pointerEvents="none"
      style={[styles.canvas, { width: canvasWidth }]}
      onLayout={() => laidOut.set(true)}
      testID="read-aloud-control-glow-ring"
    >
      <Canvas ref={canvasRef} style={StyleSheet.absoluteFill} />
    </View>
  );
};

const PillGlowRing = (props: Props) => {
  const webGpu = useWebGpu();
  if (webGpu !== 'on') return null;
  return <GpuPillGlowRing {...props} />;
};

export default memo(PillGlowRing);

const styles = StyleSheet.create({
  canvas: {
    position: 'absolute',
    top: -MARGIN,
    right: -MARGIN,
    height: PILL_HEIGHT + 2 * MARGIN,
  },
});
