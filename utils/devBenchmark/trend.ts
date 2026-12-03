import { categoryScores, type CategoryId } from './categories';
import { isCompleteRun } from './history';
import { gateScore } from './score';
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

const sameSetup = (run: BenchmarkRun, candidate: BenchmarkRun): boolean =>
  candidate.mode === run.mode &&
  candidate.device.id === run.device.id &&
  (candidate.simulator === true) === (run.simulator === true);

const pointOf = (run: BenchmarkRun): VersionPoint => ({
  key: versionKey(run),
  label: versionLabel(run.appVersion, run.build),
  score: (run.score ?? gateScore(run)).total,
  categories: Object.fromEntries(
    categoryScores(run).map((category) => [
      category.id,
      { title: category.title, percent: Math.round(category.percent) },
    ])
  ),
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
    .map(pointOf);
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
