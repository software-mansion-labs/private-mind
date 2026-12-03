import { categoriesOfTurn, type CategoryId } from './categories';
import {
  failedTurns,
  failedTurnSentence,
  modelIssues,
  regressionSentence,
  type FailedTurn,
  type Regression,
} from './report';
import { DEV_BENCHMARK_SCENARIOS } from './scenarios';
import type { BenchmarkRun, FindingSeverity } from './types';

export type ProblemGroup = 'models' | 'turns' | 'regressions';

export interface ProblemItem {
  key: string;
  severity: FindingSeverity;
  group: ProblemGroup;
  heading: string;
  short: string;
  text: string;
  turn?: FailedTurn;
  categories: CategoryId[];
}

const READ_ALOUD_ISSUE_MARKER = 'Reverb';

const turnCategories = (scenarioTitle: string, turnNumber: number) => {
  const scenario = DEV_BENCHMARK_SCENARIOS.find(
    (item) => item.title === scenarioTitle
  );
  return scenario ? categoriesOfTurn(scenario.id, turnNumber - 1) : [];
};

const SEVERITY_RANK: Record<FindingSeverity, number> = { fail: 0, warn: 1 };

const GROUP_HEADINGS: Record<ProblemGroup, string> = {
  models: 'Models and read aloud',
  turns: 'Failed answers',
  regressions: 'Slower than the previous run',
};

const GROUP_ORDER: ProblemGroup[] = ['models', 'turns', 'regressions'];

export const problemItems = (
  run: BenchmarkRun,
  regressions: Regression[]
): ProblemItem[] => {
  const issues = modelIssues(run).map((issue): ProblemItem => ({
    key: `issue-${issue.model}-${issue.summary}`,
    severity: issue.severity,
    group: 'models',
    heading: GROUP_HEADINGS.models,
    short: `${issue.model}: ${issue.summary}`,
    text: `${issue.model}: ${issue.summary}.`,
    categories: issue.model.includes(READ_ALOUD_ISSUE_MARKER)
      ? ['readAloud']
      : [],
  }));
  const turns = failedTurns(run).map((turn): ProblemItem => {
    const { record } = turn;
    return {
      key: `turn-${record.model}-${record.scenario}-${record.turn}`,
      severity: record.severity,
      group: 'turns',
      heading: GROUP_HEADINGS.turns,
      short: `${record.model} · ${record.scenario} turn ${record.turn}: ${record.check}`,
      text: failedTurnSentence(record),
      turn,
      categories: turnCategories(record.scenario, record.turn),
    };
  });
  const slower = regressions.map((regression): ProblemItem => ({
    key: `regression-${regression.model}-${regression.where}-${regression.metric}`,
    severity: 'warn',
    group: 'regressions',
    heading: GROUP_HEADINGS.regressions,
    short: `${regression.model} · ${regression.where}: ${regression.metric}`,
    text: regressionSentence(regression),
    categories: [],
  }));
  return [...issues, ...turns, ...slower].sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group)
  );
};

export const groupedProblems = (
  items: ProblemItem[]
): Array<{ heading: string; items: ProblemItem[] }> =>
  GROUP_ORDER.flatMap((group) => {
    const inGroup = items.filter((item) => item.group === group);
    return inGroup.length
      ? [{ heading: GROUP_HEADINGS[group], items: inGroup }]
      : [];
  });

export interface ProblemCounts {
  errors: number;
  warnings: number;
}

const isError = (item: ProblemItem): boolean =>
  item.severity === 'fail' || item.group === 'regressions';

export const problemCounts = (items: ProblemItem[]): ProblemCounts => {
  const errors = items.filter(isError).length;
  return { errors, warnings: items.length - errors };
};

const plural = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

export const problemCountsText = ({
  errors,
  warnings,
}: ProblemCounts): string =>
  [
    errors > 0 ? plural(errors, 'error') : null,
    warnings > 0 ? plural(warnings, 'warning') : null,
  ]
    .filter(Boolean)
    .join(' · ');
