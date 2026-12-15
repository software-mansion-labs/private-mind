import { d, std } from 'typegpu';
import { ACTIVITY_DOT_COUNT, Pose, TILT, rotate } from './dots';

const CYCLE_SECONDS = 4.2;
const SPIN = 0.5;
const SCATTER_REACH = 1.6;
const ARRIVE_START = 0.04;
const ARRIVE_SPREAD = 0.46;
const ARRIVE_LENGTH = 0.14;
const LEAVE_START = 0.74;
const LEAVE_SPREAD = 0.14;
const LEAVE_LENGTH = 0.1;
const FLIGHT_BOOST = 0.4;

export const buildPose = (
  home: d.v3f,
  scatter: d.v3f,
  index: number,
  time: number
) => {
  'use gpu';
  const cycle = std.fract(time / CYCLE_SECONDS);
  const order = d.f32(index) / ACTIVITY_DOT_COUNT;
  const settled = std.smoothstep(
    0,
    1,
    (cycle - (ARRIVE_START + ARRIVE_SPREAD * order)) / ARRIVE_LENGTH
  );
  const gone = std.smoothstep(
    0,
    1,
    (cycle - (LEAVE_START + LEAVE_SPREAD * (1 - order))) / LEAVE_LENGTH
  );
  const alpha = settled * (1 - gone);
  const spun = rotate(
    std.mix(scatter.mul(SCATTER_REACH), home, alpha),
    time * SPIN,
    TILT
  );
  return Pose({
    position: d.vec3f(spun.x, -spun.y, spun.z),
    alpha,
    boost: (1 - settled) * FLIGHT_BOOST,
  });
};
