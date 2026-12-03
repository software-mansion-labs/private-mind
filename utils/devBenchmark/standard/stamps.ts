import { sha256Hex } from '../sha256';
import { stableJson } from '../suite';
import type { Scenario } from '../types';
import {
  EXTENDED_BASELINE_STANDARD_SUITES,
  EXTENDED_SUITES,
} from '../extended/suites';
import { STANDARD_SUITES } from './suites';
import type { BenchmarkMode } from '../types';

export interface SuiteStamp {
  id: string;
  version: number;
  sha256: string;
  items: number;
}

export const SUITE_VERSIONS: Record<string, number> = {};

export const suiteVersionOf = (id: string): number => SUITE_VERSIONS[id] ?? 1;

export const stampOf = (id: string, scenarios: Scenario[]): SuiteStamp => ({
  id,
  version: suiteVersionOf(id),
  sha256: sha256Hex(
    stableJson(
      scenarios.map((scenario) => ({
        id: scenario.id,
        turns: scenario.turns,
      }))
    )
  ),
  items: scenarios.reduce(
    (total, scenario) => total + scenario.turns.length,
    0
  ),
});

let standardStamps: SuiteStamp[] | null = null;

export const standardSuiteStamps = (): SuiteStamp[] => {
  standardStamps ??= STANDARD_SUITES.map((suite) =>
    stampOf(suite.id, [suite.scenario])
  );
  return standardStamps;
};

export const suiteStampsFor = (mode: BenchmarkMode): SuiteStamp[] =>
  mode === 'extended'
    ? [
        ...standardSuiteStamps().filter((stamp) =>
          EXTENDED_BASELINE_STANDARD_SUITES.includes(stamp.id)
        ),
        ...EXTENDED_SUITES.map((suite) => stampOf(suite.id, suite.scenarios)),
      ]
    : standardSuiteStamps();
