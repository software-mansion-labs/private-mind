import {
  GOOD_TO_SLOW_ABOVE_FACTOR,
  OPENER_MAX_REAL_TIME_FACTOR,
  READ_ALOUD_MAX_REAL_TIME_FACTOR,
  SLOW_TO_GOOD_BELOW_FACTOR,
  SLOW_TO_TOO_SLOW_ABOVE_FACTOR,
  SPEED_PREVIOUS_READING_WEIGHT,
  STREAMING_MAX_REAL_TIME_FACTOR,
  TOO_SLOW_TO_SLOW_BELOW_FACTOR,
  READ_ALOUD_QUALITY_STEPS,
  type ReadAloudBackend,
  type ReadAloudEngine,
  type ReadAloudQuality,
  type ReadAloudQualityChoice,
} from '../constants/read-aloud';

export type DeliveryMode = 'streaming' | 'prepared' | 'undecided';

export const readAloudConfigKey = (
  os: string,
  engine: ReadAloudEngine,
  quality: ReadAloudQuality
): string => `${os === 'android' ? engine : 'ios'}:${quality}`;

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

const speedClassMode = (speedClass: SpeedClass): DeliveryMode =>
  speedClass === 'good' ? 'streaming' : 'prepared';

export const modeForFactor = (factor: number): DeliveryMode =>
  speedClassMode(plainSpeedClass(factor));

export const modeForOpenerFactor = (factor: number): DeliveryMode =>
  factor > OPENER_MAX_REAL_TIME_FACTOR ? 'prepared' : 'streaming';

export const isUsableFactor = (factor: number): boolean =>
  Number.isFinite(factor) && factor >= 0;

export const deliveryModeFor = (
  storedFactor: number | undefined,
  previous?: SpeedClass
): DeliveryMode =>
  storedFactor === undefined
    ? 'undecided'
    : speedClassMode(classifySpeed(storedFactor, previous));

export const representativeFactor = (factors: number[]): number | null => {
  const measured = factors.length > 1 ? factors.slice(1) : factors;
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

export interface ReadAloudSelectionInput {
  os: string;
  engine: ReadAloudEngine;
  quality: ReadAloudQualityChoice;
  factors: Record<string, number>;
  speedClasses?: Record<string, SpeedClassRecord>;
  primary: ReadAloudBackend | null;
  alternativeBlocked?: boolean;
  failed?: ReadAloudBackend[];
}

const ALTERNATIVE_OF: Record<ReadAloudBackend, ReadAloudBackend> = {
  gpu: 'cpu',
  cpu: 'gpu',
};

const ALL_QUALITIES = Object.keys(
  READ_ALOUD_QUALITY_STEPS
) as ReadAloudQuality[];

export const effectiveReadAloudQuality = (
  os: string,
  engine: ReadAloudEngine,
  choice: ReadAloudQualityChoice,
  factors: Record<string, number>
): ReadAloudQuality => {
  if (choice !== 'auto') return choice;
  const balanced = factors[readAloudConfigKey(os, engine, 'balanced')];
  if (balanced !== undefined && balanced > STREAMING_MAX_REAL_TIME_FACTOR) {
    return 'fast';
  }
  return 'balanced';
};

const factorAtEffectiveQuality = (
  input: ReadAloudSelectionInput,
  engine: ReadAloudEngine
): number | undefined => {
  const quality = effectiveReadAloudQuality(
    input.os,
    engine,
    input.quality,
    input.factors
  );
  return input.factors[readAloudConfigKey(input.os, engine, quality)];
};

const speedClassAtEffectiveQuality = (
  input: ReadAloudSelectionInput,
  engine: ReadAloudEngine
): SpeedClass | undefined => {
  const quality = effectiveReadAloudQuality(
    input.os,
    engine,
    input.quality,
    input.factors
  );
  const key = readAloudConfigKey(input.os, engine, quality);
  const factor = input.factors[key];
  if (factor === undefined) return undefined;
  return classifySpeed(
    factor,
    recordedSpeedClass(input.factors, input.speedClasses ?? {}, key)
  );
};

export const storedFactorsFor = (
  os: string,
  engine: ReadAloudEngine,
  factors: Record<string, number>
): number[] =>
  ALL_QUALITIES.map(
    (quality) => factors[readAloudConfigKey(os, engine, quality)]
  ).filter((factor): factor is number => factor !== undefined);

const alternativeFactor = (
  input: ReadAloudSelectionInput,
  alternative: ReadAloudBackend
): number | undefined => {
  const atQuality = factorAtEffectiveQuality(input, alternative);
  if (atQuality !== undefined) return atQuality;
  const stored = storedFactorsFor(input.os, alternative, input.factors);
  return stored.length > 0 ? Math.min(...stored) : undefined;
};

export const effectiveReadAloudEngine = (
  input: ReadAloudSelectionInput
): ReadAloudEngine => {
  const { os, engine, primary } = input;
  if (os !== 'android') return 'auto';
  if (engine !== 'auto') return engine;
  if (primary === null) return 'auto';
  const failed = input.failed ?? [];
  const alternative = ALTERNATIVE_OF[primary];
  if (failed.includes(primary)) {
    return failed.includes(alternative) ? primary : alternative;
  }
  if (failed.includes(alternative)) return primary;
  const primaryFactor = factorAtEffectiveQuality(input, primary);
  if (primaryFactor === undefined) return primary;
  const measured = alternativeFactor(input, alternative);
  if (measured !== undefined) {
    return measured < primaryFactor ? alternative : primary;
  }
  const tooSlow = speedClassAtEffectiveQuality(input, primary) === 'too-slow';
  return tooSlow && !input.alternativeBlocked ? alternative : primary;
};

export const isUntriedAlternative = (
  input: ReadAloudSelectionInput,
  engine: ReadAloudEngine
): boolean =>
  input.os === 'android' &&
  input.engine === 'auto' &&
  input.primary !== null &&
  engine !== 'auto' &&
  engine !== input.primary &&
  storedFactorsFor(input.os, engine, input.factors).length === 0;

export const allQualityConfigKeys = (
  os: string,
  engine: ReadAloudEngine
): string[] =>
  ALL_QUALITIES.map((quality) => readAloudConfigKey(os, engine, quality));

export const areBothEnginesUnusable = (
  input: ReadAloudSelectionInput
): boolean =>
  input.os === 'android' &&
  input.engine === 'auto' &&
  input.primary !== null &&
  (input.failed ?? []).includes(input.primary) &&
  (input.failed ?? []).includes(ALTERNATIVE_OF[input.primary]);
