import { categoryScores, type CategoryId } from './categories';
import { modelEntries } from './leaderboard';
import type { BenchmarkRun } from './types';

export interface HeatmapColumn {
  id: CategoryId;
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
  categoryId: CategoryId;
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

export const heatmapOf = (run: BenchmarkRun): Heatmap => {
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
