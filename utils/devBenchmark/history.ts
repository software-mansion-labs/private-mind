import { isSuiteOnlyMode } from './modePlan';
import { categoryScores, type CategoryId } from './categories';
import { runDeviceKey } from './deviceKey';
import { modelEntries } from './leaderboard';
import { modelCatalogId } from './modelKeys';
import { isModelTested, runStatusOf } from './report';
import { gateScore } from './score';
import { standardScore } from './standard/results';
import { runScenarioSetVersion } from './suite';
import type { BenchmarkRun } from './types';

export interface RunComparison {
  previous: BenchmarkRun;
  scoreDelta: number | null;
  categoryDeltas: Partial<Record<CategoryId, number>>;
  modelDeltas: Record<string, number>;
}

export const isCompleteRun = (run: BenchmarkRun): boolean =>
  runStatusOf(run) === 'finished' &&
  run.models.length > 0 &&
  run.models.every((model) => !!model.skippedReason || isModelTested(model));

const isComparable = (run: BenchmarkRun, candidate: BenchmarkRun): boolean =>
  isCompleteRun(candidate) &&
  candidate.mode === run.mode &&
  runDeviceKey(candidate) === runDeviceKey(run) &&
  runScenarioSetVersion(candidate) === runScenarioSetVersion(run) &&
  candidate.startedAt < run.startedAt;

const isOtherVersion = (run: BenchmarkRun, candidate: BenchmarkRun): boolean =>
  candidate.appVersion !== run.appVersion || candidate.build !== run.build;

const latestFirst = (a: BenchmarkRun, b: BenchmarkRun): number =>
  b.startedAt.localeCompare(a.startedAt);

export const previousFinishedRun = (
  run: BenchmarkRun,
  history: BenchmarkRun[]
): BenchmarkRun | null => {
  const candidates = history
    .filter((candidate) => isComparable(run, candidate))
    .sort(latestFirst);
  return (
    candidates.find((candidate) => isOtherVersion(run, candidate)) ??
    candidates[0] ??
    null
  );
};

const percentsOf = (run: BenchmarkRun): Partial<Record<CategoryId, number>> =>
  Object.fromEntries(
    categoryScores(run).map((category) => [
      category.id,
      Math.round(category.percent),
    ])
  );

const modelScoresOf = (run: BenchmarkRun): Record<string, number> =>
  Object.fromEntries(
    modelEntries(run).flatMap((entry) =>
      entry.state === 'tested' && entry.score !== null
        ? [[modelCatalogId(entry.model), entry.score]]
        : []
    )
  );

const deltasOf = <Key extends string>(
  current: Partial<Record<Key, number>>,
  previous: Partial<Record<Key, number>>
): Partial<Record<Key, number>> =>
  Object.fromEntries(
    (Object.keys(current) as Key[]).flatMap((key) => {
      const before = previous[key];
      const now = current[key];
      return before === undefined || now === undefined
        ? []
        : [[key, now - before]];
    })
  ) as Partial<Record<Key, number>>;

const scoreDeltaOf = (
  run: BenchmarkRun,
  previous: BenchmarkRun
): number | null => {
  if (isSuiteOnlyMode(run.mode)) {
    const now = standardScore(run);
    const before = standardScore(previous);
    return now === null || before === null ? null : now - before;
  }
  const now = run.score ?? gateScore(run);
  const before = previous.score ?? gateScore(previous);
  return now.scoreVersion === before.scoreVersion && now.basis === before.basis
    ? now.total - before.total
    : null;
};

export const compareRuns = (
  run: BenchmarkRun,
  previous: BenchmarkRun
): RunComparison => ({
  previous,
  scoreDelta: scoreDeltaOf(run, previous),
  categoryDeltas: deltasOf(percentsOf(run), percentsOf(previous)),
  modelDeltas: deltasOf(modelScoresOf(run), modelScoresOf(previous)) as Record<
    string,
    number
  >,
});

export const comparisonWithHistory = (
  run: BenchmarkRun,
  history: BenchmarkRun[]
): RunComparison | null => {
  if (!isCompleteRun(run)) return null;
  const previous = previousFinishedRun(run, history);
  return previous ? compareRuns(run, previous) : null;
};
