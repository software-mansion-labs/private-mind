import { DEV_BENCHMARK_SCENARIOS } from './scenarios';
import {
  EXTENDED_BASELINE_STANDARD_SUITES,
  EXTENDED_SCENARIOS,
  extendedEstimatedMs,
} from './extended/suites';
import {
  STANDARD_SCENARIOS,
  STANDARD_SUITES,
  standardEstimatedMsPerModel,
} from './standard/suites';
import type { BenchmarkMode, Scenario } from './types';

export const runsBaseSet = (mode: BenchmarkMode): boolean =>
  mode !== 'standard' && mode !== 'extended';

export const runsStandardSuites = (mode: BenchmarkMode): boolean =>
  mode === 'standard' || mode === 'wide' || mode === 'extended';

export const runsExtended = (mode: BenchmarkMode): boolean =>
  mode === 'extended';

export const isSuiteOnlyMode = (mode: BenchmarkMode): boolean =>
  mode === 'standard' || mode === 'extended';

export const runsVariants = (mode: BenchmarkMode): boolean => mode === 'wide';

export const runsReadAloud = (mode: BenchmarkMode): boolean =>
  mode === 'full' || mode === 'wide' || mode === 'release';

export const runsReferenceModelsOnly = (mode: BenchmarkMode): boolean =>
  mode === 'release' || mode === 'extended';

export const fixesConversationMemory = (mode: BenchmarkMode): boolean =>
  mode === 'wide' || mode === 'standard' || mode === 'extended';

export const baseScenariosFor = (mode: BenchmarkMode): Scenario[] =>
  runsBaseSet(mode) ? DEV_BENCHMARK_SCENARIOS : [];

export const standardScenariosFor = (mode: BenchmarkMode): Scenario[] => {
  if (mode === 'extended') {
    return [
      ...STANDARD_SUITES.filter((suite) =>
        EXTENDED_BASELINE_STANDARD_SUITES.includes(suite.id)
      ).map((suite) => suite.scenario),
      ...EXTENDED_SCENARIOS,
    ];
  }
  return runsStandardSuites(mode) ? STANDARD_SCENARIOS : [];
};

export const standardTurnsFor = (mode: BenchmarkMode): number =>
  standardScenariosFor(mode).reduce(
    (total, scenario) => total + scenario.turns.length,
    0
  );

export const standardEstimatedMsFor = (mode: BenchmarkMode): number => {
  if (mode === 'extended') {
    const baseline = STANDARD_SUITES.filter((suite) =>
      EXTENDED_BASELINE_STANDARD_SUITES.includes(suite.id)
    ).reduce(
      (total, suite) =>
        total + suite.scenario.turns.length * suite.estimatedTurnMs,
      0
    );
    return baseline + extendedEstimatedMs(EXTENDED_SCENARIOS);
  }
  return runsStandardSuites(mode) ? standardEstimatedMsPerModel() : 0;
};

export const findScenario = (id: string): Scenario | undefined =>
  DEV_BENCHMARK_SCENARIOS.find((scenario) => scenario.id === id) ??
  STANDARD_SCENARIOS.find((scenario) => scenario.id === id) ??
  EXTENDED_SCENARIOS.find((scenario) => scenario.id === id);
