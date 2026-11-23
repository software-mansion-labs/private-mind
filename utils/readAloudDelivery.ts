import {
  READ_ALOUD_MAX_REAL_TIME_FACTOR,
  STREAMING_MAX_REAL_TIME_FACTOR,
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

export const speedVerdictFor = (factor: number | undefined): SpeedVerdict => {
  if (factor === undefined) return 'unknown';
  if (factor <= STREAMING_MAX_REAL_TIME_FACTOR) return 'good';
  if (factor <= READ_ALOUD_MAX_REAL_TIME_FACTOR) return 'slow';
  return 'too-slow';
};

export const modeForFactor = (factor: number): DeliveryMode =>
  factor <= STREAMING_MAX_REAL_TIME_FACTOR ? 'streaming' : 'prepared';

export const deliveryModeFor = (storedFactor: number | undefined) =>
  storedFactor === undefined ? 'undecided' : modeForFactor(storedFactor);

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
  const slow = primaryFactor > STREAMING_MAX_REAL_TIME_FACTOR;
  return slow && !input.alternativeBlocked ? alternative : primary;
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
