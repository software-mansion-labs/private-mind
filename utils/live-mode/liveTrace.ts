let marks: [string, number][] = [];

export const markLive = (name: string) => {
  marks.push([name, Date.now()]);
};

export const takeLiveTrace = (): [string, number][] => {
  const taken = marks;
  marks = [];
  return taken;
};

const LEVEL_FRAME_SAMPLES = 480;
const BROKEN_LEVEL = 0.35;
const BROKEN_MODULATION = 0.3;
const MIN_FRAMES_TO_JUDGE = 30;

export const chunkSoundShape = (samples: ArrayLike<number>) => {
  let energy = 0;
  let crossings = 0;
  const frameLevels: number[] = [];
  let frameEnergy = 0;
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i];
    energy += value * value;
    frameEnergy += value * value;
    if (i > 0 && value >= 0 !== samples[i - 1] >= 0) crossings += 1;
    if ((i + 1) % LEVEL_FRAME_SAMPLES === 0) {
      frameLevels.push(Math.sqrt(frameEnergy / LEVEL_FRAME_SAMPLES));
      frameEnergy = 0;
    }
  }
  const mean =
    frameLevels.reduce((total, level) => total + level, 0) /
    Math.max(1, frameLevels.length);
  const spread = Math.sqrt(
    frameLevels.reduce((total, level) => total + (level - mean) ** 2, 0) /
      Math.max(1, frameLevels.length)
  );
  const level = Math.sqrt(energy / Math.max(1, samples.length));
  const crossingRate = crossings / Math.max(1, samples.length);
  const modulation = mean > 0 ? spread / mean : 0;
  const broken =
    !Number.isFinite(level) ||
    level > BROKEN_LEVEL ||
    (frameLevels.length > MIN_FRAMES_TO_JUDGE &&
      modulation < BROKEN_MODULATION);
  return {
    shape: `${level.toFixed(3)}:${crossingRate.toFixed(3)}:${modulation.toFixed(2)}`,
    broken,
  };
};
