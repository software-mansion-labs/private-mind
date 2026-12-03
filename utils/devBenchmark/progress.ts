import { isCannedAnswer } from './checks';
import {
  chatTokPerSMedian,
  isBaseTested,
  isModelTested,
  standardTurnsFinished,
  TURNS_PER_MODEL,
  variantTurnsFinished,
} from './report';
import { findScenario, runsBaseSet, runsStandardSuites } from './modePlan';
import { standardTurnsPerModel } from './standard/suites';
import type { BenchmarkRun, ModelResult, Verdict } from './types';
import { variantLabel, variantPlanFor, variantTurnCount } from './variants';

export const MIN_TURNS_FOR_ETA = 3;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const BYTES_PER_GB = 1024 ** 3;

export interface RunProgress {
  modelNumber: number;
  modelCount: number;
  modelName: string | null;
  scenarioTitle: string | null;
  turnNumber: number | null;
  turnCount: number | null;
  turnsDone: number;
  turnsTotal: number;
  fraction: number;
  elapsedMs: number;
  etaMs: number | null;
  peakMemoryBytes: number | null;
}

export interface ModelSummary {
  passed: number;
  warned: number;
  failed: number;
  total: number;
  loadFailed: boolean;
  skipped: boolean;
  tokPerS: number | null;
  ttftMs: number | null;
}

const finalAttempts = (model: ModelResult) =>
  model.scenarios.flatMap((scenario) =>
    scenario.turns.flatMap((turn) => {
      const attempt = turn.attempts.at(-1);
      return attempt ? [attempt] : [];
    })
  );

const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const turnVerdicts = (model: ModelResult): Verdict[] =>
  model.scenarios.flatMap((scenario) =>
    scenario.turns.map((turn) => turn.verdict)
  );

export const modelSummary = (model: ModelResult): ModelSummary => {
  const verdicts = turnVerdicts(model);
  const ttfts = finalAttempts(model)
    .filter((attempt) => !isCannedAnswer(attempt))
    .flatMap((attempt) => {
      const ttft = attempt.timings.ttftMs;
      return ttft !== null && ttft > 0 ? [ttft] : [];
    });
  return {
    passed: verdicts.filter((verdict) => verdict === 'pass').length,
    warned: verdicts.filter((verdict) => verdict === 'warn').length,
    failed: verdicts.filter((verdict) => verdict === 'fail').length,
    total: verdicts.length,
    loadFailed: !!model.loadError,
    skipped: !!model.skippedReason,
    tokPerS: chatTokPerSMedian(model),
    ttftMs: median(ttfts),
  };
};

const VERDICT_RANK: Record<Verdict, number> = { fail: 0, warn: 1, pass: 2 };

export const modelsFailuresFirst = (models: ModelResult[]): ModelResult[] =>
  models
    .map((model, index) => ({ model, index }))
    .sort(
      (a, b) =>
        VERDICT_RANK[a.model.verdict] - VERDICT_RANK[b.model.verdict] ||
        a.index - b.index
    )
    .map((entry) => entry.model);

export const formatDuration = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.round(ms / MS_PER_SECOND));
  const hours = Math.floor(
    totalSeconds / (SECONDS_PER_MINUTE * MINUTES_PER_HOUR)
  );
  const minutes = Math.floor(
    (totalSeconds / SECONDS_PER_MINUTE) % MINUTES_PER_HOUR
  );
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  if (hours > 0) return `${hours} h ${minutes} min`;
  if (minutes > 0) return `${minutes} min ${seconds} s`;
  return `${seconds} s`;
};

export const formatTtft = (ms: number | null): string =>
  ms === null ? '–' : `${Math.round(ms)} ms`;

const ESTIMATED_CONTEXT_CAPACITY = 8192;
const ESTIMATED_PRODUCTION_TEMPERATURE = 0.6;

export const estimatedVariantTurns = (ramGB: number): number =>
  variantTurnCount(
    variantPlanFor(
      ramGB,
      ESTIMATED_CONTEXT_CAPACITY,
      ESTIMATED_PRODUCTION_TEMPERATURE
    )
  );

const variantTurnsPerModel = (run: BenchmarkRun): number => {
  if (run.mode !== 'wide') return 0;
  const planned = run.models.flatMap((model) =>
    model.variantTurnsPlanned === undefined ? [] : [model.variantTurnsPlanned]
  );
  return planned.length
    ? Math.round(
        planned.reduce((sum, count) => sum + count, 0) / planned.length
      )
    : estimatedVariantTurns(run.device.ramGB);
};

const currentPosition = (
  model: ModelResult | undefined
): Pick<RunProgress, 'scenarioTitle' | 'turnNumber' | 'turnCount'> => {
  const empty = { scenarioTitle: null, turnNumber: null, turnCount: null };
  if (!model || model.loadError || isModelTested(model)) return empty;
  const baseDone = isBaseTested(model);
  const inVariants = baseDone && !!model.variantScenarios?.length;
  const inStandard = baseDone && !!model.standardScenarios?.length;
  const active = inVariants
    ? model.variantScenarios!.at(-1)
    : inStandard
      ? model.standardScenarios!.at(-1)
      : model.scenarios.at(-1);
  const definition = findScenario(active?.scenarioId ?? '');
  if (!active || !definition) return empty;
  return {
    scenarioTitle: active.variant
      ? `${active.title} · ${variantLabel(active.variant)}`
      : active.title,
    turnNumber: Math.min(active.turns.length + 1, definition.turns.length),
    turnCount: definition.turns.length,
  };
};

export const runProgress = (
  run: BenchmarkRun,
  queue: Array<{ modelId: number }>,
  nowMs: number
): RunProgress => {
  const resumedModels = run.models.filter(
    (model) => !queue.some((entry) => entry.modelId === model.modelId)
  ).length;
  const modelCount =
    queue.length === 0 && run.plannedModels
      ? run.plannedModels
      : queue.length + resumedModels;
  const skipped = run.models.filter((model) => model.skippedReason).length;
  const turnsPerModel =
    (runsBaseSet(run.mode) ? TURNS_PER_MODEL : 0) +
    (runsStandardSuites(run.mode) ? standardTurnsPerModel() : 0) +
    variantTurnsPerModel(run);
  const turnsTotal = Math.max(1, (modelCount - skipped) * turnsPerModel);
  const baseTurns = run.models.flatMap((model) =>
    model.scenarios.flatMap((scenario) => scenario.turns)
  );
  const variantTurns = run.models.reduce(
    (total, model) => total + variantTurnsFinished(model),
    0
  );
  const standardTurns = run.models.reduce(
    (total, model) => total + standardTurnsFinished(model),
    0
  );
  const turnsDone = Math.min(
    baseTurns.length + variantTurns + standardTurns,
    turnsTotal
  );
  const elapsedMs = Math.max(0, nowMs - Date.parse(run.startedAt));
  const etaMs =
    turnsDone >= MIN_TURNS_FOR_ETA
      ? (elapsedMs / turnsDone) * Math.max(0, turnsTotal - turnsDone)
      : null;
  const current = run.models.at(-1);
  const peak = current?.speed?.peakMemoryBytes;
  return {
    modelNumber: Math.min(run.models.length, modelCount),
    modelCount,
    modelName: current?.modelName ?? null,
    ...currentPosition(current),
    turnsDone,
    turnsTotal,
    fraction: turnsDone / turnsTotal,
    elapsedMs,
    etaMs,
    peakMemoryBytes: peak && peak > 0 ? peak : null,
  };
};

export const formatPeakMemory = (bytes: number): string =>
  `${(bytes / BYTES_PER_GB).toFixed(2)} GB`;
