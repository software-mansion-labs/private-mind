import { isSuiteOnlyMode } from './modePlan';
import {
  categoryScores,
  standardCategoryScores,
  type CategoryId,
  type CategoryScore,
} from './categories';
import { runDeviceKey } from './deviceKey';
import { isCompleteRun } from './history';
import { gateScore } from './score';
import { standardScore } from './standard/results';
import { runScenarioSetVersion } from './suite';
import type { BenchmarkRun } from './types';
import { versionLabel } from './versionLabel';

export interface VersionPoint {
  key: string;
  label: string;
  score: number;
  categories: Partial<Record<CategoryId, { title: string; percent: number }>>;
  startedAt: string;
}

export interface CategoryChange {
  id: CategoryId;
  title: string;
  from: number | null;
  to: number | null;
  delta: number | null;
}

export interface VersionComparison {
  from: VersionPoint;
  to: VersionPoint;
  scoreDelta: number;
  changes: CategoryChange[];
}

const versionKey = (run: BenchmarkRun): string =>
  `${run.appVersion}|${run.build ?? ''}`;

const hasStandardPart = (candidate: BenchmarkRun): boolean =>
  isSuiteOnlyMode(candidate.mode) ||
  (candidate.mode === 'wide' && standardScore(candidate) !== null);

const sameModeFamily = (run: BenchmarkRun, candidate: BenchmarkRun): boolean =>
  isSuiteOnlyMode(run.mode)
    ? hasStandardPart(candidate)
    : candidate.mode === run.mode;

const sameSetup = (run: BenchmarkRun, candidate: BenchmarkRun): boolean =>
  sameModeFamily(run, candidate) &&
  runDeviceKey(candidate) === runDeviceKey(run) &&
  runScenarioSetVersion(candidate) === runScenarioSetVersion(run);

const percentsOfCategories = (
  scores: CategoryScore[]
): VersionPoint['categories'] =>
  Object.fromEntries(
    scores.map((category) => [
      category.id,
      { title: category.title, percent: Math.round(category.percent) },
    ])
  );

const standardPointOf = (run: BenchmarkRun): VersionPoint => ({
  key: versionKey(run),
  label: versionLabel(run.appVersion, run.build),
  score: standardScore(run) ?? 0,
  categories: percentsOfCategories(standardCategoryScores(run)),
  startedAt: run.startedAt,
});

const gatePointOf = (run: BenchmarkRun): VersionPoint => ({
  key: versionKey(run),
  label: versionLabel(run.appVersion, run.build),
  score: (run.score ?? gateScore(run)).total,
  categories: percentsOfCategories(categoryScores(run)),
  startedAt: run.startedAt,
});

export const versionPoints = (
  run: BenchmarkRun,
  history: BenchmarkRun[]
): VersionPoint[] => {
  const latest = new Map<string, BenchmarkRun>();
  [...history, run]
    .filter(
      (candidate) => isCompleteRun(candidate) && sameSetup(run, candidate)
    )
    .forEach((candidate) => {
      const key = versionKey(candidate);
      const kept = latest.get(key);
      if (!kept || candidate.startedAt > kept.startedAt) {
        latest.set(key, candidate);
      }
    });
  return [...latest.values()]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map(isSuiteOnlyMode(run.mode) ? standardPointOf : gatePointOf);
};

const changeOf = (
  id: CategoryId,
  from: VersionPoint,
  to: VersionPoint
): CategoryChange => {
  const before = from.categories[id];
  const after = to.categories[id];
  return {
    id,
    title: (after ?? before)!.title,
    from: before?.percent ?? null,
    to: after?.percent ?? null,
    delta: before && after ? after.percent - before.percent : null,
  };
};

export const compareVersions = (
  from: VersionPoint,
  to: VersionPoint
): VersionComparison => {
  const ids = [
    ...new Set([
      ...(Object.keys(to.categories) as CategoryId[]),
      ...(Object.keys(from.categories) as CategoryId[]),
    ]),
  ];
  return {
    from,
    to,
    scoreDelta: to.score - from.score,
    changes: ids.map((id) => changeOf(id, from, to)),
  };
};
