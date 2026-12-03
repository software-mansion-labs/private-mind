import { primaryFinding, verdictOf } from './checks';
import { runDeviceKey } from './deviceKey';
import { modelCatalogId } from './modelKeys';
import { runsBaseSet } from './modePlan';
import { chatTokPerSMedian, isModelTested, runStatusOf } from './report';
import { DEV_BENCHMARK_SCENARIOS } from './scenarios';
import { runScenarioSetVersion } from './suite';
import type {
  BenchmarkRun,
  ModelResult,
  ReverbResult,
  ScenarioResult,
  TurnResult,
} from './types';

export const SPEED_DROP_LIMIT = 0.15;
export const NOISE_FLOOR = 0.05;

export interface KnownFailureTag {
  device?: string;
  model: string;
  turnId: string;
  check: string;
}

export type ReleaseStatus = 'pass' | 'fail' | 'noBaseline';

export interface TurnFlip {
  model: string;
  catalogId: string;
  turnId: string;
  scenario: string;
  turn: number;
  check: string | null;
  known: boolean;
}

export interface SpeedChange {
  model: string;
  catalogId: string;
  before: number;
  now: number;
  change: number;
  limit: number;
  regression: boolean;
}

export interface PassRates {
  turns: number;
  firstTry: number;
  afterRetry: number;
}

export interface ReleaseCheckResult {
  status: ReleaseStatus;
  baselineStartedAt: string | null;
  baselineVersion: string | null;
  regressions: TurnFlip[];
  knownFlips: TurnFlip[];
  improvements: TurnFlip[];
  now: PassRates;
  before: PassRates;
  speed: SpeedChange[];
  notLoading: string[];
  reverbProblem: string | null;
  reasons: string[];
}

const BASELINE_MODES = new Set(['release', 'full', 'wide']);

const isBaselineCandidate = (run: BenchmarkRun, other: BenchmarkRun): boolean =>
  BASELINE_MODES.has(other.mode) &&
  runsBaseSet(other.mode) &&
  runStatusOf(other) === 'finished' &&
  runDeviceKey(other) === runDeviceKey(run) &&
  runScenarioSetVersion(other) === runScenarioSetVersion(run) &&
  (run.suiteHash === undefined ||
    other.suiteHash === undefined ||
    other.suiteHash === run.suiteHash) &&
  (other.webSource ?? 'live') === (run.webSource ?? 'live') &&
  other.startedAt < run.startedAt;

export const releaseBaseline = (
  run: BenchmarkRun,
  history: BenchmarkRun[]
): BenchmarkRun | null => {
  const candidates = history
    .filter((other) => isBaselineCandidate(run, other))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return (
    candidates.find((other) => other.seed === run.seed) ?? candidates[0] ?? null
  );
};

const turnId = (scenarioId: string, index: number): string =>
  DEV_BENCHMARK_SCENARIOS.find((scenario) => scenario.id === scenarioId)?.turns[
    index
  ]?.id ?? `${scenarioId}#${index + 1}`;

const passesFirstTry = (turn: TurnResult): boolean =>
  turn.attempts[0] ? verdictOf(turn.attempts[0].findings) !== 'fail' : false;

const passesAfterRetry = (turn: TurnResult): boolean => turn.verdict !== 'fail';

const failingCheck = (turn: TurnResult): string | null => {
  const last = turn.attempts.at(-1);
  return last ? (primaryFinding(last.findings)?.check ?? null) : null;
};

interface KeyedTurn {
  model: ModelResult;
  scenario: ScenarioResult;
  turn: TurnResult;
}

const keyedTurns = (run: BenchmarkRun): Map<string, KeyedTurn> => {
  const keyed = new Map<string, KeyedTurn>();
  for (const model of run.models) {
    if (model.skippedReason || model.loadError) continue;
    for (const scenario of model.scenarios) {
      for (const turn of scenario.turns) {
        if (turn.skipped) continue;
        keyed.set(
          `${modelCatalogId(model)}|${turnId(scenario.scenarioId, turn.index)}`,
          { model, scenario, turn }
        );
      }
    }
  }
  return keyed;
};

const isKnown = (
  tags: KnownFailureTag[],
  device: string,
  catalogId: string,
  id: string,
  check: string | null
): boolean =>
  tags.some(
    (tag) =>
      (tag.device === undefined || tag.device === device) &&
      tag.model === catalogId &&
      tag.turnId === id &&
      (check === null || tag.check === check)
  );

const rates = (turns: TurnResult[]): PassRates => ({
  turns: turns.length,
  firstTry: turns.filter(passesFirstTry).length,
  afterRetry: turns.filter(passesAfterRetry).length,
});

const relativeSpread = (values: number[] | undefined): number | null => {
  if (!values || values.length < 2) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)]!;
  return middle > 0 ? (sorted.at(-1)! - sorted[0]!) / middle : null;
};

export const speedLimit = (now: ModelResult, before: ModelResult): number => {
  const spreads = [
    relativeSpread(now.speed?.tokPerSRepeats),
    relativeSpread(before.speed?.tokPerSRepeats),
  ].filter((value): value is number => value !== null);
  return spreads.length ? Math.max(NOISE_FLOOR, ...spreads) : SPEED_DROP_LIMIT;
};

const speedChanges = (
  run: BenchmarkRun,
  baseline: BenchmarkRun
): SpeedChange[] =>
  run.models.flatMap((model) => {
    const match = baseline.models.find(
      (other) => modelCatalogId(other) === modelCatalogId(model)
    );
    if (!match) return [];
    const now = chatTokPerSMedian(model);
    const before = chatTokPerSMedian(match);
    if (now === null || before === null || before <= 0) return [];
    const change = (now - before) / before;
    const limit = speedLimit(model, match);
    return [
      {
        model: model.modelName,
        catalogId: modelCatalogId(model),
        before,
        now,
        change,
        limit,
        regression: run.simulator !== true && change < -limit,
      },
    ];
  });

const notLoadingModels = (
  run: BenchmarkRun,
  baseline: BenchmarkRun
): string[] =>
  baseline.models
    .filter((model) => !model.loadError && !model.skippedReason)
    .flatMap((model) => {
      const match = run.models.find(
        (other) => modelCatalogId(other) === modelCatalogId(model)
      );
      return match && match.loadError ? [match.modelName] : [];
    });

const reverbProblemOf = (
  now: ReverbResult | undefined,
  before: ReverbResult | undefined,
  simulator: boolean
): string | null => {
  if (before?.status !== 'ok') return null;
  if (now?.status === 'error') return `read aloud failed: ${now.error ?? ''}`;
  const nowRtf = now?.aggregate?.medianRealTimeFactor;
  const beforeRtf = before.aggregate?.medianRealTimeFactor;
  if (simulator || !nowRtf || !beforeRtf) return null;
  const change = (nowRtf - beforeRtf) / beforeRtf;
  return change > SPEED_DROP_LIMIT
    ? `read aloud real-time factor ${Math.round(change * 100)}% worse`
    : null;
};

const flipOf = (
  keyed: KeyedTurn,
  id: string,
  device: string,
  tags: KnownFailureTag[]
): TurnFlip => {
  const check = failingCheck(keyed.turn);
  const catalogId = modelCatalogId(keyed.model);
  return {
    model: keyed.model.modelName,
    catalogId,
    turnId: id,
    scenario: keyed.scenario.title,
    turn: keyed.turn.index + 1,
    check,
    known: isKnown(tags, device, catalogId, id, check),
  };
};

const EMPTY_RATES: PassRates = { turns: 0, firstTry: 0, afterRetry: 0 };

export const releaseCheck = (
  run: BenchmarkRun,
  history: BenchmarkRun[],
  tags: KnownFailureTag[]
): ReleaseCheckResult => {
  const baseline = releaseBaseline(run, history);
  if (!baseline) {
    return {
      status: 'noBaseline',
      baselineStartedAt: null,
      baselineVersion: null,
      regressions: [],
      knownFlips: [],
      improvements: [],
      now: rates([...keyedTurns(run).values()].map((item) => item.turn)),
      before: EMPTY_RATES,
      speed: [],
      notLoading: [],
      reverbProblem: null,
      reasons: ['no finished run on this device to compare with'],
    };
  }
  const device = runDeviceKey(run);
  const nowTurns = keyedTurns(run);
  const beforeTurns = keyedTurns(baseline);
  const shared = [...nowTurns.keys()].filter((key) => beforeTurns.has(key));
  const regressions: TurnFlip[] = [];
  const knownFlips: TurnFlip[] = [];
  const improvements: TurnFlip[] = [];
  for (const key of shared) {
    const now = nowTurns.get(key)!;
    const before = beforeTurns.get(key)!;
    const id = key.split('|')[1]!;
    const nowPasses = passesAfterRetry(now.turn);
    const beforePasses = passesAfterRetry(before.turn);
    if (beforePasses && !nowPasses) {
      const flip = flipOf(now, id, device, tags);
      (flip.known ? knownFlips : regressions).push(flip);
    }
    if (!beforePasses && nowPasses) {
      improvements.push(flipOf(before, id, device, tags));
    }
  }
  const speed = speedChanges(run, baseline);
  const notLoading = notLoadingModels(run, baseline);
  const reverbProblem = reverbProblemOf(
    run.reverb,
    baseline.reverb,
    run.simulator === true
  );
  const reasons = [
    ...(regressions.length
      ? [`${regressions.length} answers that passed before now fail`]
      : []),
    ...speed
      .filter((change) => change.regression)
      .map(
        (change) =>
          `${change.model} decode speed fell ${Math.round(-change.change * 100)}%`
      ),
    ...notLoading.map((name) => `${name} no longer loads`),
    ...(reverbProblem ? [reverbProblem] : []),
    ...run.models
      .filter((model) => !isModelTested(model) && !model.skippedReason)
      .map((model) => `${model.modelName} did not finish`),
  ];
  const sharedTurns = (source: Map<string, KeyedTurn>) =>
    rates(shared.map((key) => source.get(key)!.turn));
  return {
    status: reasons.length ? 'fail' : 'pass',
    baselineStartedAt: baseline.startedAt,
    baselineVersion: `${baseline.appVersion} (${baseline.build})`,
    regressions,
    knownFlips,
    improvements,
    now: sharedTurns(nowTurns),
    before: sharedTurns(beforeTurns),
    speed,
    notLoading,
    reverbProblem,
    reasons,
  };
};
