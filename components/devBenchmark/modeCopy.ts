import type { BenchmarkMode } from '../../utils/devBenchmark/types';

export const MODE_LABELS: Record<BenchmarkMode, string> = {
  quick: 'Quick',
  full: 'Full',
  wide: 'Wide',
};

export const MODE_DESCRIPTIONS: Record<BenchmarkMode, string> = {
  quick: 'One downloaded model on every scenario. Never updates records.',
  full: 'Every built-in model and read aloud. Finished runs update records.',
  wide: 'Full, plus other context sizes and temperatures to find what breaks.',
};
