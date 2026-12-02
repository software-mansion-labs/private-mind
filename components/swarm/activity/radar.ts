import { d, std } from 'typegpu';
import { ACTIVITY_DOT_COUNT, Pose, wrap } from './dots';

const RING_RADII = [0.3, 0.6, 0.9, 1.15];
const RING_TWIST = 0.4;
const BLIP_SHARE = 0.07;
const BLIP_MIN_RADIUS = 0.2;
const TAU = Math.PI * 2;
const SWEEP_SPEED = 2.3;
const TRAIL_DECAY = 1.5;
const BLIP_DECAY = 0.35;
const RESTING_ALPHA = 0.2;
const TRAIL_BOOST = 0.45;

export const radarRings = (phase: readonly number[]) => {
  const total = RING_RADII.reduce((sum, r) => sum + r, 0);
  const rings: [number, number][] = [[0, 0]];
  RING_RADII.forEach((radius, ring) => {
    const n =
      ring === RING_RADII.length - 1
        ? ACTIVITY_DOT_COUNT - rings.length
        : Math.round(((ACTIVITY_DOT_COUNT - 1) * radius) / total);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU + ring * RING_TWIST;
      rings.push([Math.cos(a) * radius, Math.sin(a) * radius]);
    }
  });
  return rings.map(([x, y], i) => ({
    ring: d.vec2f(x, y),
    blip: phase[i] < BLIP_SHARE && Math.hypot(x, y) > BLIP_MIN_RADIUS ? 1 : 0,
  }));
};

export const radarPose = (ring: d.v2f, blip: number, time: number) => {
  'use gpu';
  const isBlip = blip > 0.5;
  const lag = wrap(time * SWEEP_SPEED - std.atan2(ring.y, ring.x), TAU);
  const decay = std.select(d.f32(TRAIL_DECAY), BLIP_DECAY, isBlip);
  const lit = std.select(
    std.exp(-lag * decay),
    d.f32(1),
    std.length(ring) < 0.001
  );
  return Pose({
    position: d.vec3f(ring.x, ring.y, 0),
    alpha: RESTING_ALPHA + (1 - RESTING_ALPHA) * lit,
    boost: lit * std.select(d.f32(TRAIL_BOOST), 1, isBlip),
  });
};
