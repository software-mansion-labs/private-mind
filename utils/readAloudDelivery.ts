import {
  READ_ALOUD_MAX_REAL_TIME_FACTOR,
  STREAMING_MAX_REAL_TIME_FACTOR,
  type ReadAloudEngine,
  type ReadAloudQuality,
} from '../constants/read-aloud';

export type DeliveryMode = 'streaming' | 'prepared' | 'undecided';

export const readAloudConfigKey = (
  os: string,
  engine: ReadAloudEngine,
  quality: ReadAloudQuality
): string => `${os === 'android' ? engine : 'ios'}:${quality}`;

export type SpeedVerdict = 'unknown' | 'good' | 'slow' | 'too-slow';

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
