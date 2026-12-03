import { CHECK_VERSIONS } from './checks';
import { baseScenariosFor, standardScenariosFor } from './modePlan';
import type { BenchmarkMode, BenchmarkRun, Scenario } from './types';

export const SCENARIO_SET_VERSION = 2;
export const LEGACY_SCENARIO_SET_VERSION = 1;

const HASH_MODULUS = 2 ** 32;
const HASH_SEEDS = [5381, 52711];
const HASH_MULTIPLIERS = [33, 131];
const HASH_RADIX = 16;
const HASH_WIDTH = 8;

export const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
};

const polynomialHash = (text: string, seed: number, factor: number): string => {
  let hash = seed;
  for (let at = 0; at < text.length; at++) {
    hash = (hash * factor + text.charCodeAt(at)) % HASH_MODULUS;
  }
  return hash.toString(HASH_RADIX).padStart(HASH_WIDTH, '0');
};

const textHash = (text: string): string =>
  HASH_SEEDS.map((seed, at) =>
    polynomialHash(text, seed, HASH_MULTIPLIERS[at]!)
  ).join('');

export const suiteHashOf = (scenarios: Scenario[]): string =>
  textHash(stableJson({ scenarios, checks: CHECK_VERSIONS }));

export const suiteHashFor = (mode: BenchmarkMode): string =>
  suiteHashOf([...baseScenariosFor(mode), ...standardScenariosFor(mode)]);

export const runScenarioSetVersion = (run: BenchmarkRun): number =>
  run.scenarioSetVersion ?? LEGACY_SCENARIO_SET_VERSION;

export const turnIdOf = (
  scenarios: Scenario[],
  scenarioId: string,
  index: number
): string | undefined =>
  scenarios.find((scenario) => scenario.id === scenarioId)?.turns[index]?.id;
