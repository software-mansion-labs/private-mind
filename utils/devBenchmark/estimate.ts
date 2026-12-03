import { runsBaseSet, runsReadAloud, runsStandardSuites } from './modePlan';
import { estimatedVariantTurns } from './progress';
import { TURNS_PER_MODEL } from './report';
import { standardEstimatedMsPerModel } from './standard/suites';
import type { BenchmarkMode, BenchmarkRun } from './types';

export const DEFAULT_TURN_MS = 25_000;
export const MODEL_OVERHEAD_MS = 90_000;
export const READ_ALOUD_MS = 150_000;

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOUR_ROUNDING_MINUTES = 5;
const MINUTE_ROUNDING_MINUTES = 1;
const QUICK_MODEL_COUNT = 1;

const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

export const medianTurnMs = (
  history: BenchmarkRun[],
  deviceId: string
): number | null =>
  median(
    history
      .filter((run) => run.device.id === deviceId)
      .flatMap((run) =>
        run.models.flatMap((model) =>
          model.scenarios.flatMap((scenario) =>
            scenario.turns.flatMap((turn) => {
              const turnMs = turn.attempts[0]?.timings.turnMs;
              return turnMs && turnMs > 0 ? [turnMs] : [];
            })
          )
        )
      )
  );

export const estimateRunMs = ({
  mode,
  modelCount,
  ramGB,
  turnMs,
}: {
  mode: BenchmarkMode;
  modelCount: number;
  ramGB: number;
  turnMs: number | null;
}): number => {
  const models = mode === 'quick' ? QUICK_MODEL_COUNT : modelCount;
  const baseTurns = runsBaseSet(mode) ? TURNS_PER_MODEL : 0;
  const turnsPerModel =
    baseTurns + (mode === 'wide' ? estimatedVariantTurns(ramGB) : 0);
  const perTurn = turnMs ?? DEFAULT_TURN_MS;
  const standardMs = runsStandardSuites(mode)
    ? standardEstimatedMsPerModel()
    : 0;
  const readAloud = runsReadAloud(mode) ? READ_ALOUD_MS : 0;
  return (
    models * (turnsPerModel * perTurn + standardMs + MODEL_OVERHEAD_MS) +
    readAloud
  );
};

const roundTo = (value: number, step: number): number =>
  Math.max(step, Math.round(value / step) * step);

export const formatEstimate = (ms: number): string => {
  const minutes = ms / MS_PER_MINUTE;
  if (minutes < MINUTES_PER_HOUR) {
    return `about ${roundTo(minutes, MINUTE_ROUNDING_MINUTES)} min`;
  }
  const rounded = roundTo(minutes, HOUR_ROUNDING_MINUTES);
  const hours = Math.floor(rounded / MINUTES_PER_HOUR);
  const rest = rounded % MINUTES_PER_HOUR;
  return rest === 0 ? `about ${hours} h` : `about ${hours} h ${rest} min`;
};
