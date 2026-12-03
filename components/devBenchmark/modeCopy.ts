import type { BenchmarkMode } from '../../utils/devBenchmark/types';

export const MODE_LABELS: Record<BenchmarkMode, string> = {
  quick: 'Quick',
  full: 'Full',
  wide: 'Wide',
  standard: 'Standard',
};

export const MODE_DESCRIPTIONS: Record<BenchmarkMode, string> = {
  quick: 'One downloaded model on every scenario. Never updates records.',
  full: 'Every built-in model and read aloud. Finished runs update records.',
  wide: 'Full, the standard suites, and other context sizes and temperatures to find what breaks.',
  standard:
    'Public-benchmark-style suites on every model: math, knowledge, reasoning, IFEval, needle. No PM Gate Score, no records.',
};
