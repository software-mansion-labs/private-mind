import type { BenchmarkMode } from '../../utils/devBenchmark/types';

export const MODE_LABELS: Record<BenchmarkMode, string> = {
  quick: 'Quick',
  full: 'Full',
  wide: 'Wide',
};

export const MODE_DESCRIPTIONS: Record<BenchmarkMode, string> = {
  quick: 'Tests one downloaded model on every scenario. Never updates records.',
  full: 'Tests every built-in model this device can run and Reverb; missing models download one by one. Only finished full runs update records.',
  wide: 'Everything Full does, then repeats web search, documents and chat with other context sizes and temperatures to find what breaks. Takes several times longer.',
};
