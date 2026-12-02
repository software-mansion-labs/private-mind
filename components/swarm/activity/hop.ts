import { d, std } from 'typegpu';
import {
  ACTIVITY_DOT_COUNT,
  Pose,
  TILT,
  activityLayout,
  rotate,
  seededRandom,
  wrap,
  type Vec3,
} from './dots';

const STEPS = 5;
export const HOP_PATH_LENGTH = STEPS * 2;
const NEIGHBOUR_MIN_DOT = 0.82;
const NEIGHBOUR_TRIES = 24;
const RATE = 0.7;
const PHASE_SPREAD = 3;
const HOP_SHARE = 0.35;
const LIFT = 0.17;
const SPIN = 0.3;
const BASE_ALPHA = 0.5;
const HOP_BOOST = 0.8;

export const hopPaths = (sphere: readonly Vec3[]) => {
  const random = seededRandom(ACTIVITY_DOT_COUNT * 13 + 5);
  return sphere.flatMap((_, start) => {
    const stops = [start];
    let current = start;
    for (let step = 0; step < STEPS; step++) {
      let next = current;
      for (let attempt = 0; attempt < NEIGHBOUR_TRIES; attempt++) {
        const candidate = Math.floor(random() * ACTIVITY_DOT_COUNT);
        const [ax, ay, az] = sphere[current];
        const [bx, by, bz] = sphere[candidate];
        if (
          candidate !== current &&
          ax * bx + ay * by + az * bz > NEIGHBOUR_MIN_DOT
        ) {
          next = candidate;
          break;
        }
      }
      stops.push(next);
      current = next;
    }
    return stops
      .concat(stops.slice(1, -1).reverse())
      .map((index) => d.vec4f(...sphere[index], 0));
  });
};

const pathStop = (base: number, step: number) => {
  'use gpu';
  const along = wrap(step, d.f32(HOP_PATH_LENGTH));
  return activityLayout.$.paths[base + d.u32(along)].xyz;
};

export const hopPose = (index: number, phase: number, time: number) => {
  'use gpu';
  const progress = time * RATE + phase * PHASE_SPREAD;
  const step = std.floor(progress);
  const base = index * HOP_PATH_LENGTH;
  const from = pathStop(base, step);
  const to = pathStop(base, step + 1);
  const travel = std.smoothstep(0, 1, (progress - step) / HOP_SHARE);
  const lift = std.sin(Math.PI * travel);
  const between = std.mix(from, to, travel);
  const reach = (1 + LIFT * lift) / std.max(std.length(between), 0.0001);
  return Pose({
    position: rotate(between.mul(reach), time * SPIN, TILT),
    alpha: BASE_ALPHA + (1 - BASE_ALPHA) * lift,
    boost: lift * HOP_BOOST,
  });
};
