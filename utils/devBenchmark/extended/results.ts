import { wilsonInterval, normalizedAccuracy, type Interval } from '../stats';
import { extractLetter } from '../standard/extract';
import { tallyOfScenario } from '../standard/results';
import { STANDARD_SUITES } from '../standard/suites';
import type {
  BenchmarkRun,
  ModelResult,
  Scenario,
  ScenarioResult,
} from '../types';
import { RAG_KINDS } from './authored';
import { longContextLengthOf, SHUFFLE_SUITES } from './generated';
import {
  EXTENDED_SUITES,
  extendedSuiteOfScenario,
  type ExtendedSuite,
  type ExtendedSuiteId,
} from './suites';

const FULL_PERCENT = 100;
const FOUR_OPTION_CHANCE = 0.25;
const EFFECTIVE_LENGTH_THRESHOLD = 0.8;

const CHANCE: Partial<Record<ExtendedSuiteId, number>> = {
  shuffle: FOUR_OPTION_CHANCE,
  belebele: FOUR_OPTION_CHANCE,
};

export interface Tally {
  correct: number;
  judged: number;
}

export interface ExtendedSuiteScore extends Tally {
  id: ExtendedSuiteId;
  title: string;
  percent: number | null;
  normalized: number | null;
  interval: Interval | null;
}

const isMeasured = (model: ModelResult): boolean =>
  !model.skippedReason && !model.loadError;

const isScoredTurn = (
  scenario: Scenario | undefined,
  index: number
): boolean => {
  const turn = scenario?.turns[index];
  return !!turn && (!!turn.extended || !!turn.standard);
};

const scenarioOf = (suite: ExtendedSuite, id: string): Scenario | undefined =>
  suite.scenarios.find((scenario) => scenario.id === id);

const resultsOf = (
  model: ModelResult,
  suite: ExtendedSuite
): ScenarioResult[] =>
  (model.standardScenarios ?? []).filter((result) =>
    suite.scenarios.some((scenario) => scenario.id === result.scenarioId)
  );

export const tallyOfResults = (
  suite: ExtendedSuite,
  results: ScenarioResult[],
  keep: (turnId: string) => boolean = () => true
): Tally => {
  let correct = 0;
  let judged = 0;
  for (const result of results) {
    const scenario = scenarioOf(suite, result.scenarioId);
    for (const turn of result.turns) {
      if (turn.skipped || !isScoredTurn(scenario, turn.index)) continue;
      if (!keep(scenario!.turns[turn.index]!.id)) continue;
      judged += 1;
      if (turn.verdict !== 'fail') correct += 1;
    }
  }
  return { correct, judged };
};

const percentOf = (tally: Tally): number | null =>
  tally.judged === 0 ? null : (FULL_PERCENT * tally.correct) / tally.judged;

export const extendedSuiteScores = (model: ModelResult): ExtendedSuiteScore[] =>
  EXTENDED_SUITES.flatMap((suite) => {
    const tally = tallyOfResults(suite, resultsOf(model, suite));
    if (tally.judged === 0) return [];
    const percent = percentOf(tally);
    const chance = CHANCE[suite.id];
    return [
      {
        id: suite.id,
        title: suite.title,
        ...tally,
        percent,
        normalized:
          percent === null || chance === undefined
            ? percent
            : normalizedAccuracy(percent, chance),
        interval: wilsonInterval(tally.correct, tally.judged),
      },
    ];
  });

export const ragBreakdown = (
  model: ModelResult
): Record<'answerable' | 'unanswerable' | 'counterfactual', Tally> => {
  const suite = EXTENDED_SUITES.find((item) => item.id === 'rag')!;
  const results = resultsOf(model, suite);
  const of = (kind: string) =>
    tallyOfResults(suite, results, (id) => RAG_KINDS[id] === kind);
  return {
    answerable: of('answerable'),
    unanswerable: of('unanswerable'),
    counterfactual: of('counterfactual'),
  };
};

export interface ShuffleRobustness {
  suite: string;
  original: number | null;
  shuffled: number | null;
  delta: number | null;
}

const standardPercent = (
  model: ModelResult,
  suiteId: string
): number | null => {
  const suite = STANDARD_SUITES.find((item) => item.id === suiteId);
  const result = model.standardScenarios?.find(
    (item) => item.scenarioId === suite?.scenarioId
  );
  if (!result) return null;
  const tally = tallyOfScenario(result);
  return tally.judged === 0
    ? null
    : (FULL_PERCENT * tally.correct) / tally.judged;
};

export const shuffleRobustness = (model: ModelResult): ShuffleRobustness[] => {
  const suite = EXTENDED_SUITES.find((item) => item.id === 'shuffle')!;
  return SHUFFLE_SUITES.flatMap((id) => {
    const result = resultsOf(model, suite).find(
      (item) => item.scenarioId === `ext-shuffle-${id}`
    );
    if (!result) return [];
    const tally = tallyOfResults(suite, [result]);
    const shuffled = percentOf(tally);
    const original = standardPercent(model, id);
    return [
      {
        suite: id,
        original,
        shuffled,
        delta:
          shuffled === null || original === null ? null : shuffled - original,
      },
    ];
  });
};

export const alwaysSameLetterShare = (model: ModelResult): number | null => {
  const suite = EXTENDED_SUITES.find((item) => item.id === 'shuffle')!;
  const counts = new Map<string, number>();
  let answered = 0;
  for (const result of resultsOf(model, suite)) {
    const scenario = scenarioOf(suite, result.scenarioId);
    for (const turn of result.turns) {
      const expectation = scenario?.turns[turn.index]?.standard;
      const final = turn.attempts.at(-1)?.final;
      if (turn.skipped || expectation?.kind !== 'letter' || !final) continue;
      const letter = extractLetter(
        final,
        expectation.options,
        expectation.choices
      );
      if (!letter) continue;
      answered += 1;
      counts.set(letter, (counts.get(letter) ?? 0) + 1);
    }
  }
  return answered === 0 ? null : Math.max(...counts.values()) / answered;
};

export interface LongContextLength {
  tokens: number;
  correct: number;
  judged: number;
}

export const longContextByLength = (
  model: ModelResult
): LongContextLength[] => {
  const suite = EXTENDED_SUITES.find((item) => item.id === 'longctx')!;
  const byLength = new Map<number, Tally>();
  for (const result of resultsOf(model, suite)) {
    const scenario = scenarioOf(suite, result.scenarioId);
    for (const turn of result.turns) {
      const id = scenario?.turns[turn.index]?.id;
      const tokens = id ? longContextLengthOf(id) : null;
      if (turn.skipped || tokens === null) continue;
      const tally = byLength.get(tokens) ?? { correct: 0, judged: 0 };
      tally.judged += 1;
      if (turn.verdict !== 'fail') tally.correct += 1;
      byLength.set(tokens, tally);
    }
  }
  return [...byLength]
    .sort(([a], [b]) => a - b)
    .map(([tokens, tally]) => ({ tokens, ...tally }));
};

export const effectiveLength = (
  lengths: LongContextLength[],
  threshold = EFFECTIVE_LENGTH_THRESHOLD
): number | null => {
  let effective: number | null = null;
  for (const length of lengths) {
    if (length.judged === 0 || length.correct / length.judged < threshold)
      break;
    effective = length.tokens;
  }
  return effective;
};

const mean = (values: number[]): number | null =>
  values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;

export const modelExtendedScore = (model: ModelResult): number | null =>
  mean(
    extendedSuiteScores(model).flatMap((suite) =>
      suite.normalized === null ? [] : [suite.normalized]
    )
  );

export const extendedScore = (run: BenchmarkRun): number | null => {
  const score = mean(
    run.models
      .filter(isMeasured)
      .flatMap((model) => modelExtendedScore(model) ?? [])
  );
  return score === null ? null : Math.round(score);
};

export const hasExtendedResults = (run: BenchmarkRun): boolean =>
  run.models.some(
    (model) =>
      extendedSuiteScores(model).length > 0 ||
      !!model.speedProtocol ||
      !!model.sustained
  );

export { extendedSuiteOfScenario };
