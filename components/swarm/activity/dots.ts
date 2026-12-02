import tgpu, { d, std } from 'typegpu';

export const ACTIVITY_DOT_COUNT = 70;
export const TILT = 0.35;

const GOLDEN_ANGLE = 2.39996;

export type Vec3 = [number, number, number];

export const seededRandom = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
};

export const sphereDots = () => {
  const random = seededRandom(ACTIVITY_DOT_COUNT * 7 + 3);
  const sphere: Vec3[] = Array.from({ length: ACTIVITY_DOT_COUNT }, (_, i) => {
    const y = -1 + (2 * (i + 0.5)) / ACTIVITY_DOT_COUNT;
    const r = Math.sqrt(1 - y * y);
    return [Math.cos(i * GOLDEN_ANGLE) * r, y, Math.sin(i * GOLDEN_ANGLE) * r];
  });
  const phase = sphere.map(() => random());
  const scatter = sphere.map((): Vec3 => {
    const u = random() * 6.283;
    const v = Math.acos(2 * random() - 1);
    const r = 1.15 + random() * 0.45;
    return [
      Math.sin(v) * Math.cos(u) * r,
      Math.cos(v) * r,
      Math.sin(v) * Math.sin(u) * r,
    ];
  });
  return { sphere, phase, scatter };
};

export const DotSource = d.struct({
  home: d.vec3f,
  phase: d.f32,
  scatter: d.vec3f,
  blip: d.f32,
  ring: d.vec2f,
});

export const Frame = d.struct({
  front: d.vec4f,
  back: d.vec4f,
  size: d.f32,
  time: d.f32,
  pixelScale: d.f32,
  kind: d.f32,
});

export const activityLayout = tgpu.bindGroupLayout({
  dots: { storage: d.arrayOf(DotSource) },
  paths: { storage: d.arrayOf(d.vec4f) },
  frame: { uniform: Frame },
});

export const Pose = d.struct({
  position: d.vec3f,
  alpha: d.f32,
  boost: d.f32,
});

export const rotate = (p: d.v3f, yaw: number, pitch: number): d.v3f => {
  'use gpu';
  const cy = std.cos(yaw);
  const sy = std.sin(yaw);
  const x = p.x * cy + p.z * sy;
  const z = p.z * cy - p.x * sy;
  const cx = std.cos(pitch);
  const sx = std.sin(pitch);
  return d.vec3f(x, p.y * cx - z * sx, p.y * sx + z * cx);
};

export const wrap = (value: number, length: number): number => {
  'use gpu';
  return value - std.floor(value / length) * length;
};
