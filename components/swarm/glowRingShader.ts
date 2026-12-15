import tgpu, { d, std, type TgpuRoot } from 'typegpu';

const Frame = d.struct({
  canvas: d.vec2f,
  pill: d.vec2f,
  margin: d.f32,
  pixelScale: d.f32,
  spin: d.f32,
  fullness: d.f32,
  grey: d.f32,
  strength: d.f32,
  halo: d.f32,
  tail: d.f32,
  emitCenter: d.vec2f,
  emit: d.f32,
  emitTime: d.f32,
});

export const GLOW_RING_FRAME_FLOATS = 16;

const PALETTE_SIZE = 4;
const Palette = d.arrayOf(d.vec4f, PALETTE_SIZE);

export type Rgba = readonly [number, number, number, number];
export type GlowRingPalette = readonly [Rgba, Rgba, Rgba, neutral: Rgba];

const layout = tgpu.bindGroupLayout({
  frame: { uniform: Frame },
  palette: { uniform: Palette },
});

const RING_WIDTH = 2;
const HALO_FALLOFF = 5;
const GRADIENT_STOPS = 3;
const EMIT_WAVES = 3;
const EMIT_PERIOD = 1.5;
const EMIT_FROM = 2.5;
const EMIT_TO = 12;
const EMIT_STROKE = 1.7;
const EMIT_SPREAD = 0.92;

const ringColor = (k: number): d.v3f => {
  'use gpu';
  const f = std.fract(k) * GRADIENT_STOPS;
  const i = std.floor(f);
  const next = i + 1 - std.floor((i + 1) / GRADIENT_STOPS) * GRADIENT_STOPS;
  const a = layout.$.palette[d.i32(i)].xyz;
  const b = layout.$.palette[d.i32(next)].xyz;
  const t = f - i;
  return std.mix(a, b, t * t * (3 - 2 * t));
};

const alongStadium = (q: d.v2f, run: number, r: number): number => {
  'use gpu';
  if (std.abs(q.x) <= run) {
    return std.select(2 * run + Math.PI * r + (run - q.x), q.x + run, q.y < 0);
  }
  if (q.x > run) {
    return 2 * run + (std.atan2(q.y, q.x - run) + Math.PI / 2) * r;
  }
  return (
    4 * run + Math.PI * r + (std.atan2(-q.y, -(q.x + run)) + Math.PI / 2) * r
  );
};

const emittedWaves = (point: d.v2f): d.v4f => {
  'use gpu';
  const f = layout.$.frame;
  const p = point.sub(
    d.vec2f(f.canvas.x - f.margin - f.pill.x, f.margin).add(f.emitCenter)
  );
  const dist = std.length(p);
  const angle = std.atan2(std.abs(p.y), p.x);
  const within = std.clamp(
    (EMIT_SPREAD - angle) * dist * f.pixelScale + 0.5,
    0,
    1
  );
  let color = d.vec3f(0);
  let alpha = d.f32(0);
  for (let i = 0; i < EMIT_WAVES; i++) {
    const t = std.fract(f.emitTime / EMIT_PERIOD + d.f32(i) / EMIT_WAVES);
    const grown = 1 - (1 - t) * (1 - t);
    const radius = std.mix(EMIT_FROM, EMIT_TO, grown);
    const life = std.smoothstep(0, 0.2, t) * (1 - std.smoothstep(0.35, 1, t));
    const line = std.clamp(
      (EMIT_STROKE / 2 - std.abs(dist - radius)) * f.pixelScale + 0.5,
      0,
      1
    );
    const a = line * within * life * f.emit;
    const tint = std.mix(layout.$.palette[0].xyz, layout.$.palette[1].xyz, t);
    color = tint.mul(a).add(color.mul(1 - a));
    alpha = a + alpha * (1 - a);
  }
  return d.vec4f(color, alpha);
};

const createPipeline = (root: TgpuRoot, format: GPUTextureFormat) =>
  root.createRenderPipeline({
    vertex: ({ $vertexIndex }) => {
      'use gpu';
      const corner = d.vec2f(
        std.select(d.f32(-1), d.f32(3), $vertexIndex === 1),
        std.select(d.f32(-1), d.f32(3), $vertexIndex === 2)
      );
      const size = layout.$.frame.canvas;
      return {
        $position: d.vec4f(corner.x, corner.y, 0, 1),
        point: d.vec2f(
          ((corner.x + 1) / 2) * size.x,
          ((1 - corner.y) / 2) * size.y
        ),
      };
    },
    fragment: ({ point }) => {
      'use gpu';
      const f = layout.$.frame;
      const r = f.pill.y / 2;
      const run = std.max(0, f.pill.x / 2 - r);
      const center = d.vec2f(
        f.canvas.x - f.margin - f.pill.x / 2,
        f.margin + r
      );
      const q = point.sub(center);
      const outside =
        std.length(d.vec2f(std.max(std.abs(q.x) - run, 0), q.y)) - r;

      const perimeter = 4 * run + 2 * Math.PI * r;
      const u = alongStadium(q, run, r) / perimeter;
      const behind = std.fract(f.spin - u);
      const fromHead = std.clamp(1 - behind / f.tail, 0, 1);
      const comet = fromHead * fromHead;
      const mask = std.mix(comet, d.f32(1), f.fullness);

      const neutral = layout.$.palette[3];
      const color = std.mix(ringColor(u - f.spin), neutral.xyz, f.grey);
      const tone = std.mix(d.f32(1), neutral.w, f.grey);

      const stroke = std.clamp(
        (RING_WIDTH / 2 - std.abs(outside + RING_WIDTH / 2)) * f.pixelScale +
          0.5,
        0,
        1
      );
      const ringAlpha = stroke * mask * f.strength * tone;

      const haloReach = std.max(outside, 0);
      const haloAlpha =
        f.halo *
        mask *
        std.exp(-haloReach / HALO_FALLOFF) *
        std.smoothstep(-1, 0, outside) *
        (1 - std.smoothstep(f.margin * 0.6, f.margin, haloReach));

      const alpha = ringAlpha + haloAlpha * (1 - ringAlpha);
      const waves = emittedWaves(point);
      return d.vec4f(
        waves.xyz.add(color.mul(alpha * (1 - waves.w))),
        waves.w + alpha * (1 - waves.w)
      );
    },
    targets: {
      format,
      blend: {
        color: {
          srcFactor: 'one',
          dstFactor: 'one-minus-src-alpha',
          operation: 'add',
        },
        alpha: {
          srcFactor: 'one',
          dstFactor: 'one-minus-src-alpha',
          operation: 'add',
        },
      },
    },
    primitive: { topology: 'triangle-list' },
  });

const paletteValues = (palette: GlowRingPalette) =>
  palette.map(([r, g, b, a]) => d.vec4f(r / 255, g / 255, b / 255, a));

const pipelines = new WeakMap<
  TgpuRoot,
  Map<GPUTextureFormat, GPURenderPipeline>
>();

const pipelineFor = (root: TgpuRoot, format: GPUTextureFormat) => {
  let byFormat = pipelines.get(root);
  if (!byFormat) {
    byFormat = new Map();
    pipelines.set(root, byFormat);
  }
  let pipeline = byFormat.get(format);
  if (!pipeline) {
    pipeline = root.unwrap(createPipeline(root, format));
    byFormat.set(format, pipeline);
  }
  return pipeline;
};

export const prepareGlowRing = (
  root: TgpuRoot,
  format: GPUTextureFormat,
  colors: GlowRingPalette
) => {
  const frame = root.createBuffer(Frame).$usage('uniform');
  const palette = root
    .createBuffer(Palette, paletteValues(colors))
    .$usage('uniform');
  return {
    device: root.device,
    pipeline: pipelineFor(root, format),
    group: root.unwrap(root.createBindGroup(layout, { frame, palette })),
    frameBuffer: root.unwrap(frame),
    writePalette: (next: GlowRingPalette) => palette.write(paletteValues(next)),
    release: () => {
      frame.destroy();
      palette.destroy();
    },
  };
};
