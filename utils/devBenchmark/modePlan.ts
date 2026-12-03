import { DEV_BENCHMARK_SCENARIOS } from './scenarios';
import { STANDARD_SCENARIOS } from './standard/suites';
import type { BenchmarkMode, Scenario } from './types';

export const runsBaseSet = (mode: BenchmarkMode): boolean =>
  mode !== 'standard';

export const runsStandardSuites = (mode: BenchmarkMode): boolean =>
  mode === 'standard' || mode === 'wide';

export const runsVariants = (mode: BenchmarkMode): boolean => mode === 'wide';

export const runsReadAloud = (mode: BenchmarkMode): boolean =>
  mode === 'full' || mode === 'wide' || mode === 'release';

export const runsReferenceModelsOnly = (mode: BenchmarkMode): boolean =>
  mode === 'release';

export const fixesConversationMemory = (mode: BenchmarkMode): boolean =>
  mode === 'wide' || mode === 'standard';

export const baseScenariosFor = (mode: BenchmarkMode): Scenario[] =>
  runsBaseSet(mode) ? DEV_BENCHMARK_SCENARIOS : [];

export const standardScenariosFor = (mode: BenchmarkMode): Scenario[] =>
  runsStandardSuites(mode) ? STANDARD_SCENARIOS : [];

export const findScenario = (id: string): Scenario | undefined =>
  DEV_BENCHMARK_SCENARIOS.find((scenario) => scenario.id === id) ??
  STANDARD_SCENARIOS.find((scenario) => scenario.id === id);
