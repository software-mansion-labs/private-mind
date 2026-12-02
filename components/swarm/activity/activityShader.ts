import { d, std, type TgpuRoot } from 'typegpu';
import {
  ACTIVITY_DOT_COUNT,
  DotSource,
  Frame,
  activityLayout,
  sphereDots,
} from './dots';
import { radarPose, radarRings } from './radar';
import { hopPaths, hopPose } from './hop';
import { buildPose } from './build';

export type ActivityKind = 'radar' | 'hop' | 'build';

export const ACTIVITY_KIND_INDEX: Record<ActivityKind, number> = {
  radar: 0,
  hop: 1,
  build: 2,
};

export { ACTIVITY_DOT_COUNT };
export const ACTIVITY_QUAD_VERTICES = 4;
export const ACTIVITY_FRAME_FLOATS = 12;

const ORB_UNIT = 0.4;
const EDGE_FEATHER = 1;

const createSources = () => {
  const { sphere, phase, scatter } = sphereDots();
  const rings = radarRings(phase);
  const dots = sphere.map((home, i) => ({
    home: d.vec3f(...home),
    phase: phase[i],
    scatter: d.vec3f(...scatter[i]),
    blip: rings[i].blip,
    ring: rings[i].ring,
  }));
  return { dots, paths: hopPaths(sphere) };
};

const createPipeline = (root: TgpuRoot, format: GPUTextureFormat) =>
  root.createRenderPipeline({
    vertex: ({ $vertexIndex, $instanceIndex }) => {
      'use gpu';
      const f = activityLayout.$.frame;
      const dot = activityLayout.$.dots[$instanceIndex];
      let pose = buildPose(dot.home, dot.scatter, $instanceIndex, f.time);
      if (f.kind < 0.5) {
        pose = radarPose(dot.ring, dot.blip, f.time);
      } else if (f.kind < 1.5) {
        pose = hopPose($instanceIndex, dot.phase, f.time);
      }

      const depth = std.clamp((pose.position.z + 1) / 2, 0, 1);
      const fade = std.clamp((1 - depth) * 0.85 - pose.boost * 0.7, 0, 1);
      const radius =
        (0.5 + f.size * 0.0135) * (0.6 + 0.5 * depth) * (1 + pose.boost * 0.7);
      const corner = d.vec2f(
        d.f32($vertexIndex & 1) * 2 - 1,
        d.f32($vertexIndex >>> 1) * 2 - 1
      );
      const local = corner.mul(radius + EDGE_FEATHER / f.pixelScale);
      const center = d
        .vec2f(pose.position.x, pose.position.y)
        .mul(f.size * ORB_UNIT)
        .add(f.size / 2);
      const ndc = center.add(local).div(f.size).mul(2).sub(1);
      return {
        $position: d.vec4f(ndc.x, -ndc.y, 0, 1),
        local,
        radius,
        opacity: pose.alpha * (1 - fade * 0.45),
        color: std.mix(f.front.xyz, f.back.xyz, fade),
      };
    },
    fragment: ({ local, radius, opacity, color }) => {
      'use gpu';
      const scale = activityLayout.$.frame.pixelScale;
      const coverage =
        std.clamp((radius - std.length(local)) * scale + 0.5, 0, 1) * opacity;
      return d.vec4f(color.mul(coverage), coverage);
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
    primitive: { topology: 'triangle-strip' },
  });

const createRig = (root: TgpuRoot) => {
  const { dots, paths } = createSources();
  return {
    root,
    dots: root
      .createBuffer(d.arrayOf(DotSource, ACTIVITY_DOT_COUNT), dots)
      .$usage('storage'),
    paths: root
      .createBuffer(d.arrayOf(d.vec4f, paths.length), paths)
      .$usage('storage'),
    pipelines: new Map<GPUTextureFormat, GPURenderPipeline>(),
  };
};

let sharedRig: ReturnType<typeof createRig> | null = null;

export const prepareActivity = (root: TgpuRoot, format: GPUTextureFormat) => {
  if (sharedRig?.root !== root) sharedRig = createRig(root);
  const rig = sharedRig;
  let pipeline = rig.pipelines.get(format);
  if (!pipeline) {
    pipeline = root.unwrap(createPipeline(root, format));
    rig.pipelines.set(format, pipeline);
  }
  const frame = root.createBuffer(Frame).$usage('uniform');
  return {
    device: root.device,
    pipeline,
    group: root.unwrap(
      root.createBindGroup(activityLayout, {
        dots: rig.dots,
        paths: rig.paths,
        frame,
      })
    ),
    frameBuffer: root.unwrap(frame),
    release: () => frame.destroy(),
  };
};
