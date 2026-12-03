import { modelExtendedScore } from './extended/results';
import { modelCatalogId } from './modelKeys';
import { modelGateScore, type JudgedTurn } from './score';
import { modelStandardScore } from './standard/results';
import type { BenchmarkRun, ModelResult } from './types';

export interface ModelMeasures {
  catalogId: string;
  decodeTokPerS: number | null;
  ttftMs: number | null;
  loadMs: number | null;
  peakMemoryBytes: number | null;
  quality: number | null;
  firstTryPassRate: number | null;
  standardScore: number | null;
  minAvailableBytes: number | null;
  extendedScore: number | null;
}

const hasBaseTurns = (model: ModelResult): boolean =>
  model.scenarios.some((scenario) => scenario.turns.length > 0);

export const modelMeasures = (
  run: BenchmarkRun,
  model: ModelResult,
  judged?: JudgedTurn[]
): ModelMeasures => {
  const score =
    hasBaseTurns(model) && !model.skippedReason && !model.loadError
      ? modelGateScore(run, model, judged)
      : null;
  return {
    catalogId: modelCatalogId(model),
    decodeTokPerS: model.speedProtocol?.excludedFromScore
      ? null
      : (model.speed?.tokPerS ?? null),
    ttftMs: model.speed?.ttftMs ?? null,
    loadMs: model.loadMs ?? null,
    peakMemoryBytes: model.speed?.peakMemoryBytes ?? null,
    quality: score?.quality ?? null,
    firstTryPassRate: score?.firstTryPassRate ?? null,
    standardScore: modelStandardScore(model),
    minAvailableBytes: model.memoryLedger?.minAvailableBytes ?? null,
    extendedScore: modelExtendedScore(model),
  };
};
