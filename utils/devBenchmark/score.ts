import { isCannedAnswer } from './checks';
import { DEV_BENCHMARK_SCENARIOS } from './scenarios';
import type {
  BenchmarkRun,
  ModelResult,
  ScenarioResult,
  TurnResult,
} from './types';

export const SCORE_VERSION = 1;
export const REFERENCE_DECODE_TPS = 20;
export const REFERENCE_TTFT_MS = 1500;
export const REFERENCE_RTF = 0.5;
export const QUALITY_WEIGHT = 0.5;
export const PERFORMANCE_WEIGHT = 0.3;
export const STABILITY_WEIGHT = 0.2;
export const REVERB_FAILURE_FACTOR = 0.8;
export const SIMULATOR_SCORE_LABEL = 'simulator (speed not comparable)';

const NEUTRAL_COMPONENT = 50;
const POINTS_PER_DOUBLING = 25;
const MAX_COMPONENT = 100;

export interface JudgedTurn {
  model: string;
  scenario: string;
  index: number;
  passed: boolean;
  variant?: string;
}

export interface GateScoreParts {
  turnsJudged: number;
  turnsPassed: number;
  modelsAttempted: number;
  modelsHealthy: number;
  decodeTokPerS: number | null;
  ttftMs: number | null;
  realTimeFactor: number | null;
  decodeScore: number | null;
  ttftScore: number | null;
  reverbScore: number | null;
  reverbFailed: boolean;
}

export interface GateScore {
  scoreVersion: number;
  total: number;
  quality: number;
  performance: number;
  stability: number;
  parts: GateScoreParts;
}

export const judgedTurnKey = (
  model: string,
  scenario: string,
  index: number
): string => `${model}|${scenario}|${index}`;

const median = (values: number[]): number | null => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const clamp = (value: number): number =>
  Math.min(MAX_COMPONENT, Math.max(0, value));

const componentScore = (ratio: number): number =>
  clamp(NEUTRAL_COMPONENT + POINTS_PER_DOUBLING * Math.log2(ratio));

const isPositive = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const attemptedModels = (run: BenchmarkRun): ModelResult[] =>
  run.models.filter((model) => !model.skippedReason);

const isScenarioFinished = (result: ScenarioResult): boolean => {
  if (result.error) return false;
  const definition = DEV_BENCHMARK_SCENARIOS.find(
    (scenario) => scenario.id === result.scenarioId
  );
  return !definition || result.turns.length >= definition.turns.length;
};

const isModelHealthy = (model: ModelResult): boolean =>
  !model.loadError &&
  model.scenarios.length >= DEV_BENCHMARK_SCENARIOS.length &&
  model.scenarios.every(isScenarioFinished);

const isStillBeingTested = (model: ModelResult): boolean =>
  !model.loadError && !isModelHealthy(model);

const settledModels = (
  run: BenchmarkRun,
  attempted: ModelResult[]
): ModelResult[] => {
  const current = attempted.at(-1);
  if (run.finishedAt || !current || !isStillBeingTested(current)) {
    return attempted;
  }
  return attempted.slice(0, -1);
};

const stabilityOf = (
  run: BenchmarkRun,
  attempted: ModelResult[],
  settled: ModelResult[],
  healthy: number
): number => {
  if (settled.length) return (100 * healthy) / settled.length;
  if (attempted.length && !run.finishedAt) return MAX_COMPONENT;
  return 0;
};

const finalAttempt = (turn: TurnResult) => turn.attempts.at(-1);

const generatedAttempts = (model: ModelResult) =>
  model.scenarios
    .flatMap((scenario) => scenario.turns.map(finalAttempt))
    .filter(
      (attempt): attempt is NonNullable<typeof attempt> =>
        !!attempt && !isCannedAnswer(attempt)
    );

const modelDecodeTokPerS = (model: ModelResult): number | null =>
  median(
    generatedAttempts(model)
      .map((attempt) => attempt.timings.tokPerS)
      .filter(isPositive)
  );

const modelTtftMs = (model: ModelResult): number | null =>
  median(
    generatedAttempts(model)
      .map((attempt) => attempt.timings.ttftMs)
      .filter(isPositive)
  );

const medianAcross = (values: Array<number | null>): number | null =>
  median(values.filter(isPositive));

const qualityTurns = (
  run: BenchmarkRun,
  judged?: JudgedTurn[]
): { judged: number; passed: number } => {
  if (judged) {
    const base = judged.filter((turn) => !turn.variant);
    return {
      judged: base.length,
      passed: base.filter((turn) => turn.passed).length,
    };
  }
  const turns = attemptedModels(run).flatMap((model) =>
    model.scenarios.flatMap((scenario) => scenario.turns)
  );
  return {
    judged: turns.length,
    passed: turns.filter((turn) => turn.verdict !== 'fail').length,
  };
};

const reverbRatio = (run: BenchmarkRun): number | null => {
  if (run.reverb?.status !== 'ok') return null;
  const rtf = run.reverb.aggregate?.medianRealTimeFactor;
  return isPositive(rtf) ? rtf : null;
};

const reverbFailed = (run: BenchmarkRun): boolean =>
  run.reverb?.status === 'error' || run.reverb?.status === 'running';

const average = (values: number[]): number =>
  values.length === 0
    ? 0
    : values.reduce((sum, value) => sum + value, 0) / values.length;

const round = (value: number): number => Math.round(value);

export const gateScore = (
  run: BenchmarkRun,
  judged?: JudgedTurn[]
): GateScore => {
  const turns = qualityTurns(run, judged);
  const quality = turns.judged ? (100 * turns.passed) / turns.judged : 0;

  const attempted = attemptedModels(run);
  const loaded = attempted.filter((model) => !model.loadError);
  const decodeTokPerS = medianAcross(loaded.map(modelDecodeTokPerS));
  const ttftMs = medianAcross(loaded.map(modelTtftMs));
  const realTimeFactor = reverbRatio(run);
  const decodeScore = decodeTokPerS
    ? componentScore(decodeTokPerS / REFERENCE_DECODE_TPS)
    : null;
  const ttftScore = ttftMs ? componentScore(REFERENCE_TTFT_MS / ttftMs) : null;
  const reverbScore = realTimeFactor
    ? componentScore(REFERENCE_RTF / realTimeFactor)
    : null;
  const performance = average(
    [decodeScore, ttftScore, reverbScore].filter(
      (value): value is number => value !== null
    )
  );

  const settled = settledModels(run, attempted);
  const healthy = settled.filter(isModelHealthy).length;
  const failedReverb = reverbFailed(run);
  const stabilityBase = stabilityOf(run, attempted, settled, healthy);
  const stability = failedReverb
    ? stabilityBase * REVERB_FAILURE_FACTOR
    : stabilityBase;

  const total =
    QUALITY_WEIGHT * quality +
    PERFORMANCE_WEIGHT * performance +
    STABILITY_WEIGHT * stability;

  return {
    scoreVersion: SCORE_VERSION,
    total: round(total),
    quality: round(quality),
    performance: round(performance),
    stability: round(stability),
    parts: {
      turnsJudged: turns.judged,
      turnsPassed: turns.passed,
      modelsAttempted: attempted.length,
      modelsHealthy: healthy,
      decodeTokPerS,
      ttftMs,
      realTimeFactor,
      decodeScore: decodeScore === null ? null : round(decodeScore),
      ttftScore: ttftScore === null ? null : round(ttftScore),
      reverbScore: reverbScore === null ? null : round(reverbScore),
      reverbFailed: failedReverb,
    },
  };
};

export const gateScoreLabel = (score: GateScore, simulator: boolean): string =>
  simulator ? `${score.total} · ${SIMULATOR_SCORE_LABEL}` : `${score.total}`;
