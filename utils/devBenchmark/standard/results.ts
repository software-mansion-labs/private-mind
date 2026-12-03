import type { BenchmarkRun, ModelResult, ScenarioResult } from '../types';
import { STANDARD_SUITES, standardSuiteOfScenario } from './suites';
import { normalizedAccuracy, wilsonInterval, type Interval } from '../stats';
import type { StandardSuiteId } from './types';

const FULL_PERCENT = 100;

export interface SuiteModelAccuracy {
  modelName: string;
  correct: number;
  judged: number;
  skipped: number;
  accuracy: number | null;
}

export interface SuiteAccuracy {
  suite: StandardSuiteId;
  title: string;
  chance: number;
  correct: number;
  judged: number;
  accuracy: number | null;
  normalized: number | null;
  interval: Interval | null;
  models: SuiteModelAccuracy[];
}

const isMeasured = (model: ModelResult): boolean =>
  !model.skippedReason && !model.loadError;

const accuracyOf = (correct: number, judged: number): number | null =>
  judged === 0 ? null : (FULL_PERCENT * correct) / judged;

const normalizedOf = (
  accuracy: number | null,
  chance: number
): number | null =>
  accuracy === null ? null : normalizedAccuracy(accuracy, chance);

export const tallyOfScenario = (
  scenario: ScenarioResult
): { correct: number; judged: number; skipped: number } => {
  const skipped = scenario.turns.filter((turn) => turn.skipped).length;
  const judged = scenario.turns.filter((turn) => !turn.skipped);
  return {
    correct: judged.filter((turn) => turn.verdict !== 'fail').length,
    judged: judged.length,
    skipped,
  };
};

const modelAccuracy = (
  model: ModelResult,
  suite: StandardSuiteId
): SuiteModelAccuracy | null => {
  const scenario = model.standardScenarios?.find(
    (item) => standardSuiteOfScenario(item.scenarioId)?.id === suite
  );
  if (!scenario) return null;
  const tally = tallyOfScenario(scenario);
  if (tally.judged === 0 && tally.skipped === 0) return null;
  return {
    modelName: model.modelName,
    ...tally,
    accuracy: accuracyOf(tally.correct, tally.judged),
  };
};

export const suiteAccuracies = (run: BenchmarkRun): SuiteAccuracy[] =>
  STANDARD_SUITES.flatMap((suite) => {
    const models = run.models
      .filter(isMeasured)
      .flatMap((model) => modelAccuracy(model, suite.id) ?? []);
    if (models.length === 0) return [];
    const correct = models.reduce((sum, model) => sum + model.correct, 0);
    const judged = models.reduce((sum, model) => sum + model.judged, 0);
    return [
      {
        suite: suite.id,
        title: suite.title,
        chance: suite.chance,
        correct,
        judged,
        accuracy: accuracyOf(correct, judged),
        normalized: normalizedOf(accuracyOf(correct, judged), suite.chance),
        interval: wilsonInterval(correct, judged),
        models,
      },
    ];
  });

const mean = (values: number[]): number | null =>
  values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;

export const modelStandardScore = (model: ModelResult): number | null =>
  mean(
    STANDARD_SUITES.flatMap((suite) => {
      const accuracy = modelAccuracy(model, suite.id)?.accuracy;
      return accuracy === null || accuracy === undefined ? [] : [accuracy];
    })
  );

export const standardScore = (run: BenchmarkRun): number | null => {
  const score = mean(
    run.models
      .filter(isMeasured)
      .flatMap((model) => modelStandardScore(model) ?? [])
  );
  return score === null ? null : Math.round(score);
};

export const modelNormalizedStandardScore = (
  model: ModelResult
): number | null =>
  mean(
    STANDARD_SUITES.flatMap((suite) => {
      const accuracy = modelAccuracy(model, suite.id)?.accuracy;
      return accuracy === null || accuracy === undefined
        ? []
        : [normalizedAccuracy(accuracy, suite.chance)];
    })
  );

export const normalizedStandardScore = (run: BenchmarkRun): number | null => {
  const score = mean(
    run.models
      .filter(isMeasured)
      .flatMap((model) => modelNormalizedStandardScore(model) ?? [])
  );
  return score === null ? null : Math.round(score);
};
