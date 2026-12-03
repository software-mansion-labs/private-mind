import { modelSummary } from './progress';
import { isModelTested } from './report';
import { modelStandardScore } from './standard/results';
import { gateScore, type JudgedTurn } from './score';
import type { BenchmarkRun, ModelResult } from './types';

export type ModelEntryState = 'tested' | 'testing' | 'loadFailed' | 'skipped';

export interface ModelEntry {
  model: ModelResult;
  state: ModelEntryState;
  score: number | null;
  passed: number;
  judged: number;
  tokPerS: number | null;
  ttftMs: number | null;
}

const STATE_ORDER: ModelEntryState[] = [
  'tested',
  'testing',
  'loadFailed',
  'skipped',
];

export const modelScore = (
  run: BenchmarkRun,
  model: ModelResult,
  judged?: JudgedTurn[]
): number =>
  gateScore(
    { ...run, models: [model], reverb: undefined, score: undefined },
    judged?.filter((turn) => turn.model === model.modelName)
  ).total;

const entryScore = (run: BenchmarkRun, model: ModelResult): number | null => {
  if (run.mode !== 'standard') return modelScore(run, model);
  const score = modelStandardScore(model);
  return score === null ? null : Math.round(score);
};

const stateOf = (model: ModelResult): ModelEntryState => {
  if (model.skippedReason) return 'skipped';
  if (model.loadError) return 'loadFailed';
  return isModelTested(model) ? 'tested' : 'testing';
};

const entryOf = (run: BenchmarkRun, model: ModelResult): ModelEntry => {
  const state = stateOf(model);
  const summary = modelSummary(model);
  const scored = state === 'tested' || state === 'testing';
  return {
    model,
    state,
    score: scored ? entryScore(run, model) : null,
    passed: summary.total - summary.failed,
    judged: summary.total,
    tokPerS: summary.tokPerS,
    ttftMs: summary.ttftMs,
  };
};

export const modelEntries = (run: BenchmarkRun): ModelEntry[] =>
  run.models
    .map((model) => entryOf(run, model))
    .sort(
      (a, b) =>
        STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) ||
        (b.score ?? 0) - (a.score ?? 0) ||
        a.model.modelName.localeCompare(b.model.modelName)
    );
