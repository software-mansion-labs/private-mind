import React, { memo, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import {
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { Canvas, installWebGPU, type CanvasRef } from 'react-native-webgpu';
import { useTheme } from '../../../context/ThemeContext';
import { getGpuRoot, useWebGpu } from '../../swarm/gpuRoot';
import ActivityFallback from './ActivityFallback';
import { ACTIVITY_PALETTES } from './activityPalettes';
import {
  ACTIVITY_DOT_COUNT,
  ACTIVITY_FRAME_FLOATS,
  ACTIVITY_KIND_INDEX,
  ACTIVITY_QUAD_VERTICES,
  prepareActivity,
  type ActivityKind,
} from '../../swarm/activity/activityShader';

interface Props {
  kind: ActivityKind;
  size: number;
  testID?: string;
}

const MS_PER_SECOND = 1000;
const FRAMES_PER_SECOND = 30;
const FRAME_INTERVAL_MS = MS_PER_SECOND / FRAMES_PER_SECOND - 2;
const STILL_TIME = 0.6;
const TIME_SLOT = 9;
const frameScratch = new Float32Array(ACTIVITY_FRAME_FLOATS);
let reportedStartFailure = false;

type Built = ReturnType<typeof prepareActivity> & {
  context: NonNullable<ReturnType<CanvasRef['getContext']>>;
  format: GPUTextureFormat;
  pixelScale: number;
};

const GpuActivityAnimation = ({ kind, size, testID }: Props) => {
  const { isDark } = useTheme();
  const reducedMotion = useReducedMotion();
  const canvasRef = useRef<CanvasRef>(null);
  const [built, setBuilt] = useState<Built | null>(null);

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
        const activity = prepareActivity(root, format);
        release = activity.release;
        setBuilt({
          ...activity,
          context,
          format,
          pixelScale: surface.width / surface.clientWidth,
        });
      } catch (error) {
        if (reportedStartFailure) return;
        reportedStartFailure = true;
        console.warn('Activity animation could not start', error);
      }
    })();
    return () => {
      cancelled = true;
      release?.();
    };
  }, []);

  const frameValues = useSharedValue<number[]>([]);
  useEffect(() => {
    const { front, back } = ACTIVITY_PALETTES[isDark ? 'dark' : 'light'];
    frameValues.set([
      ...front.map((c) => c / 255),
      1,
      ...back.map((c) => c / 255),
      1,
      size,
      0,
      built?.pixelScale ?? 1,
      ACTIVITY_KIND_INDEX[kind],
    ]);
  }, [built, frameValues, isDark, kind, size]);

  const lastDrawnAt = useSharedValue<number | null>(null);

  const frameCallback = useFrameCallback((frame) => {
    'worklet';
    if (!built) return;
    const previous = lastDrawnAt.get();
    if (previous === null) {
      installWebGPU();
      built.context.configure({
        device: built.device,
        format: built.format,
        alphaMode: 'premultiplied',
      });
    } else if (reducedMotion) {
      return;
    } else if (frame.timestamp - previous < FRAME_INTERVAL_MS) {
      return;
    }
    lastDrawnAt.set(frame.timestamp);

    frameScratch.set(frameValues.get());
    frameScratch[TIME_SLOT] = reducedMotion
      ? STILL_TIME
      : STILL_TIME + frame.timeSinceFirstFrame / MS_PER_SECOND;
    built.device.queue.writeBuffer(built.frameBuffer, 0, frameScratch);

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
    pass.draw(ACTIVITY_QUAD_VERTICES, ACTIVITY_DOT_COUNT);
    pass.end();
    built.device.queue.submit([encoder.finish()]);
    built.context.present();
  }, false);

  const { setActive } = frameCallback;
  useEffect(() => {
    lastDrawnAt.set(null);
    setActive(built !== null);
    return () => setActive(false);
  }, [built, isDark, lastDrawnAt, reducedMotion, setActive]);

  return (
    <Canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      pointerEvents="none"
      testID={testID}
    />
  );
};

const ActivityAnimation = (props: Props) => {
  const webGpu = useWebGpu();
  if (webGpu === 'on') return <GpuActivityAnimation {...props} />;
  if (webGpu === 'off') {
    return <ActivityFallback size={props.size} testID={props.testID} />;
  }
  return (
    <View
      style={{ width: props.size, height: props.size }}
      pointerEvents="none"
      testID={props.testID}
    />
  );
};

export default memo(ActivityAnimation);
