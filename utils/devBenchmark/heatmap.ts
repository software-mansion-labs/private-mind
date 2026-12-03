import { isSuiteOnlyMode } from './modePlan';
import { categoryScores, type CategoryId } from './categories';
import { modelEntries } from './leaderboard';
import { suiteAccuracies } from './standard/results';
import type { StandardSuiteId } from './standard/types';
import type { BenchmarkRun } from './types';

export interface HeatmapColumn {
  id: string;
  title: string;
  shortTitle: string;
}

const SHORT_TITLES: Record<CategoryId, string> = {
  chat: 'Chat',
  languages: 'Lang',
  web: 'Web',
  documents: 'RAG',
  context: 'Long',
  instructions: 'Instr',
  math: 'Math',
  knowledge: 'Know',
  reasoning: 'Reason',
  ifeval: 'IFEval',
  multilingualMath: 'MGSM',
  contextWindow: 'Ctx',
  robustness: 'Robust',
  readAloud: 'Voice',
  toolCalling: 'Tools',
};

export interface HeatmapCell {
  categoryId: string;
  percent: number | null;
}

export interface HeatmapRow {
  modelName: string;
  loaded: boolean;
  score: number | null;
  cells: HeatmapCell[];
}

export interface Heatmap {
  columns: HeatmapColumn[];
  rows: HeatmapRow[];
}

const SUITE_SHORT_TITLES: Record<StandardSuiteId, string> = {
  gsm8k: 'GSM8K',
  mmlu: 'MMLU',
  arc: 'ARC',
  hellaswag: 'HSwag',
  truthfulqa: 'TruthQA',
  ifeval: 'IFEval',
  mgsm: 'MGSM',
  bbh: 'BBH',
  needle: 'Needle',
};

const standardHeatmapOf = (run: BenchmarkRun): Heatmap => {
  const suites = suiteAccuracies(run);
  const rows = modelEntries(run)
    .filter((entry) => entry.state !== 'skipped')
    .map((entry): HeatmapRow => ({
      modelName: entry.model.modelName,
      loaded: entry.state !== 'loadFailed',
      score: entry.score,
      cells: suites.map((suite) => {
        const own = suite.models.find(
          (item) => item.modelName === entry.model.modelName
        );
        return {
          categoryId: suite.suite,
          percent:
            own?.accuracy === null || own === undefined
              ? null
              : Math.round(own.accuracy),
        };
      }),
    }));
  return {
    columns: suites.map((suite) => ({
      id: suite.suite,
      title: suite.title,
      shortTitle: SUITE_SHORT_TITLES[suite.suite],
    })),
    rows,
  };
};

export const heatmapOf = (run: BenchmarkRun): Heatmap => {
  if (isSuiteOnlyMode(run.mode)) return standardHeatmapOf(run);
  const categories = categoryScores(run);
  const rows = modelEntries(run)
    .filter((entry) => entry.state !== 'skipped')
    .map((entry): HeatmapRow => {
      const name = entry.model.modelName;
      return {
        modelName: name,
        loaded: entry.state !== 'loadFailed',
        score: entry.score,
        cells: categories.map((category) => {
          const own = category.models.find((item) => item.modelName === name);
          return {
            categoryId: category.id,
            percent: own ? Math.round(own.percent) : null,
          };
        }),
      };
    });
  return {
    columns: categories.map(({ id, title }) => ({
      id,
      title,
      shortTitle: SHORT_TITLES[id],
    })),
    rows,
  };
};
