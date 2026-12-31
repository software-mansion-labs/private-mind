import {
  GOOD_TO_SLOW_ABOVE_FACTOR,
  PLAYBACK_START_SAFETY_MARGIN,
  READ_ALOUD_MAX_REAL_TIME_FACTOR,
  SLOW_TO_GOOD_BELOW_FACTOR,
  SLOW_TO_TOO_SLOW_ABOVE_FACTOR,
  SPEED_PREVIOUS_READING_WEIGHT,
  STREAMING_MAX_REAL_TIME_FACTOR,
  TOO_SLOW_TO_SLOW_BELOW_FACTOR,
  type ReadAloudQuality,
  type ReadAloudQualityChoice,
} from '../../constants/read-aloud';

export const readAloudConfigKey = (
  os: string,
  quality: ReadAloudQuality
): string => `${os === 'android' ? 'cpu' : 'ios'}:${quality}`;

export const liveSpeedConfigKey = (os: string): string =>
  `${os === 'android' ? 'cpu' : 'ios'}:live`;

export type SpeedVerdict =
  'unknown' | 'good' | 'slow' | 'too-slow' | 'unusable';

export type SpeedClass = 'good' | 'slow' | 'too-slow';

export interface SpeedClassRecord {
  factor: number;
  speedClass: SpeedClass;
}

const plainSpeedClass = (factor: number): SpeedClass => {
  if (factor <= STREAMING_MAX_REAL_TIME_FACTOR) return 'good';
  if (factor <= READ_ALOUD_MAX_REAL_TIME_FACTOR) return 'slow';
  return 'too-slow';
};

const classAfterGood = (factor: number): SpeedClass => {
  if (factor <= GOOD_TO_SLOW_ABOVE_FACTOR) return 'good';
  return factor > SLOW_TO_TOO_SLOW_ABOVE_FACTOR ? 'too-slow' : 'slow';
};

const classAfterSlow = (factor: number): SpeedClass => {
  if (factor < SLOW_TO_GOOD_BELOW_FACTOR) return 'good';
  return factor > SLOW_TO_TOO_SLOW_ABOVE_FACTOR ? 'too-slow' : 'slow';
};

const classAfterTooSlow = (factor: number): SpeedClass => {
  if (factor >= TOO_SLOW_TO_SLOW_BELOW_FACTOR) return 'too-slow';
  return factor < SLOW_TO_GOOD_BELOW_FACTOR ? 'good' : 'slow';
};

const CLASS_AFTER: Record<SpeedClass, (factor: number) => SpeedClass> = {
  'good': classAfterGood,
  'slow': classAfterSlow,
  'too-slow': classAfterTooSlow,
};

export const classifySpeed = (
  factor: number,
  previous: SpeedClass | undefined
): SpeedClass =>
  previous === undefined
    ? plainSpeedClass(factor)
    : CLASS_AFTER[previous](factor);

export const smoothedFactor = (
  previous: number | undefined,
  reading: number
): number =>
  previous === undefined
    ? reading
    : previous * SPEED_PREVIOUS_READING_WEIGHT +
      reading * (1 - SPEED_PREVIOUS_READING_WEIGHT);

export const recordedSpeedClass = (
  factors: Record<string, number>,
  records: Record<string, SpeedClassRecord>,
  configKey: string
): SpeedClass | undefined => {
  const record = records[configKey];
  return record !== undefined && record.factor === factors[configKey]
    ? record.speedClass
    : undefined;
};

export const speedVerdictFor = (
  factor: number | undefined,
  previous?: SpeedClass
): SpeedVerdict =>
  factor === undefined ? 'unknown' : classifySpeed(factor, previous);

export const isUsableFactor = (factor: number): boolean =>
  Number.isFinite(factor) && factor >= 0;

export const representativeFactor = (factors: number[]): number | null => {
  const measured = factors.slice(1);
  if (measured.length === 0) return null;
  const sorted = [...measured].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

export const synthesisFraction = (
  segmentLengths: number[],
  segmentIndex: number,
  chunkIndex: number,
  totalChunks: number
): number => {
  const total = segmentLengths.reduce((sum, length) => sum + length, 0);
  if (total === 0 || totalChunks === 0) return 0;
  const before = segmentLengths
    .slice(0, segmentIndex)
    .reduce((sum, length) => sum + length, 0);
  const within =
    (segmentLengths[segmentIndex] ?? 0) * ((chunkIndex + 1) / totalChunks);
  return Math.min(1, (before + within) / total);
};

export const effectiveReadAloudQuality = (
  os: string,
  choice: ReadAloudQualityChoice,
  factors: Record<string, number>
): ReadAloudQuality => {
  if (choice !== 'auto') return choice;
  const balanced = factors[readAloudConfigKey(os, 'balanced')];
  if (balanced !== undefined && balanced > STREAMING_MAX_REAL_TIME_FACTOR) {
    return 'fast';
  }
  return 'balanced';
};

export const expectedChunkFactor = (
  stored: number | undefined,
  observed: number[]
): number | null => {
  const later = observed.length > 1 ? representativeFactor(observed) : null;
  const known = [stored, later].filter(
    (factor): factor is number => factor !== undefined && factor !== null
  );
  if (known.length > 0) return Math.max(...known);
  return observed[0] ?? null;
};

export interface StartCheckInput {
  bufferedSeconds: number;
  remainingSeconds: number[] | null;
  factor: number;
}

export const canStartPlayback = ({
  bufferedSeconds,
  remainingSeconds,
  factor,
}: StartCheckInput): boolean => {
  if (remainingSeconds === null) {
    return PLAYBACK_START_SAFETY_MARGIN * factor <= 1;
  }
  let arrived = 0;
  for (const seconds of remainingSeconds) {
    const finishesAfter =
      PLAYBACK_START_SAFETY_MARGIN * factor * (arrived + seconds);
    if (finishesAfter > bufferedSeconds + arrived) return false;
    arrived += seconds;
  }
  return true;
};

export const bufferSecondsNeededToStart = ({
  bufferedSeconds,
  remainingSeconds,
  factor,
}: StartCheckInput): number => {
  if (remainingSeconds === null) return Number.POSITIVE_INFINITY;
  let buffered = bufferedSeconds;
  for (let arrived = 0; arrived < remainingSeconds.length; arrived += 1) {
    const rest = remainingSeconds.slice(arrived);
    if (
      canStartPlayback({
        bufferedSeconds: buffered,
        remainingSeconds: rest,
        factor,
      })
    ) {
      return buffered;
    }
    buffered += remainingSeconds[arrived]!;
  }
  return buffered;
};

export interface ChunkPosition {
  segmentIndex: number;
  chunkIndex: number;
  totalChunks: number;
}

const sumOfSeconds = (values: number[]): number =>
  values.reduce((total, value) => total + value, 0);

export const remainingChunkSeconds = (
  estimates: number[][],
  { segmentIndex, chunkIndex, totalChunks }: ChunkPosition,
  producedInSegment: number
): number[] => {
  const estimated = estimates[segmentIndex] ?? [];
  const left = totalChunks - chunkIndex - 1;
  const inSegment =
    estimated.length === totalChunks
      ? estimated.slice(chunkIndex + 1)
      : evenShare(estimated, left, chunkIndex + 1, producedInSegment);
  return [...inSegment, ...estimates.slice(segmentIndex + 1).flat()];
};

const evenShare = (
  estimated: number[],
  count: number,
  produced: number,
  producedSeconds: number
): number[] => {
  if (count <= 0) return [];
  const leftover = sumOfSeconds(estimated) - producedSeconds;
  const each = leftover > 0 ? leftover / count : producedSeconds / produced;
  return new Array<number>(count).fill(each);
};
