import type { BenchmarkMode, WebSource } from './types';

export interface BenchmarkLaunch {
  mode: BenchmarkMode;
  seed?: number;
  autostart: boolean;
  first?: string;
  webSource: WebSource;
}

const isMode = (value: unknown): value is BenchmarkMode =>
  value === 'quick' ||
  value === 'full' ||
  value === 'wide' ||
  value === 'standard' ||
  value === 'release' ||
  value === 'extended';

const asSeed = (value: unknown): number | undefined => {
  if (typeof value !== 'string' || !/^\d{1,9}$/.test(value)) return undefined;
  const seed = Number(value);
  return seed > 0 ? seed : undefined;
};

const MAX_FIRST_CHARS = 40;

const asModelPrefix = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() && value.length <= MAX_FIRST_CHARS
    ? value.trim()
    : undefined;

export const benchmarkLaunch = (params: {
  mode?: unknown;
  seed?: unknown;
  autostart?: unknown;
  first?: unknown;
  web?: unknown;
}): BenchmarkLaunch => ({
  mode: isMode(params.mode) ? params.mode : 'quick',
  seed: asSeed(params.seed),
  autostart:
    params.autostart === '1' &&
    (params.mode === 'full' ||
      params.mode === 'wide' ||
      params.mode === 'standard' ||
      params.mode === 'release' ||
      params.mode === 'extended'),
  first: asModelPrefix(params.first),
  webSource: params.web === 'live' ? 'live' : 'fixture',
});
