import { DEV_BENCHMARK_SCENARIOS } from './scenarios';
import { gateScore, type JudgedTurn } from './score';
import type { BenchmarkRun } from './types';

export type CategoryId =
  | 'chat'
  | 'languages'
  | 'instructions'
  | 'web'
  | 'documents'
  | 'context'
  | 'readAloud'
  | 'toolCalling';

export interface CategoryDefinition {
  id: CategoryId;
  title: string;
}

export const CATEGORY_DEFINITIONS: CategoryDefinition[] = [
  { id: 'chat', title: 'Chat basics' },
  { id: 'languages', title: 'Languages' },
  { id: 'web', title: 'Web search' },
  { id: 'documents', title: 'Documents (RAG)' },
  { id: 'context', title: 'Long chats' },
  { id: 'instructions', title: 'Instructions & format' },
  { id: 'readAloud', title: 'Read aloud' },
  { id: 'toolCalling', title: 'Tool calling' },
];

export const SCENARIO_CATEGORIES: Record<string, CategoryId> = {
  'base-chat': 'chat',
  'short-facts': 'instructions',
  'document-qa': 'documents',
  'web-topic-switch': 'web',
  'web-topic-switch-answered': 'web',
  'web-topic-switch-de': 'web',
};

const BASE_LANGUAGE = 'en';
const FULL_PERCENT = 100;

export const categoryTitle = (id: CategoryId): string =>
  CATEGORY_DEFINITIONS.find((definition) => definition.id === id)?.title ?? id;

export const categoryOfScenario = (scenarioId: string): CategoryId | null =>
  SCENARIO_CATEGORIES[scenarioId] ?? null;

export const categoryOfScenarioTitle = (title: string): CategoryId | null => {
  const scenario = DEV_BENCHMARK_SCENARIOS.find((item) => item.title === title);
  return scenario ? categoryOfScenario(scenario.id) : null;
};

const languageOfTurn = (scenarioId: string, index: number): string | null =>
  DEV_BENCHMARK_SCENARIOS.find((scenario) => scenario.id === scenarioId)?.turns[
    index
  ]?.language ?? null;

export const categoriesOfTurn = (
  scenarioId: string,
  index: number
): CategoryId[] => {
  const primary = categoryOfScenario(scenarioId);
  const language = languageOfTurn(scenarioId, index);
  const spoken = language !== null && language !== BASE_LANGUAGE;
  return [
    ...(primary ? [primary] : []),
    ...(spoken ? ['languages' as const] : []),
  ];
};

export interface CategoryModelScore {
  modelName: string;
  passed: number;
  judged: number;
  percent: number;
}

export interface CategoryScore {
  id: CategoryId;
  title: string;
  passed: number;
  judged: number;
  percent: number;
  models: CategoryModelScore[];
}

interface Tally {
  passed: number;
  judged: number;
}

const percentOf = ({ passed, judged }: Tally): number =>
  (FULL_PERCENT * passed) / judged;

export const judgedTurnsOf = (run: BenchmarkRun): JudgedTurn[] =>
  run.models
    .filter((model) => !model.skippedReason)
    .flatMap((model) =>
      model.scenarios.flatMap((scenario) =>
        scenario.turns.map((turn) => ({
          model: model.modelName,
          scenario: scenario.scenarioId,
          index: turn.index,
          passed: turn.verdict !== 'fail',
        }))
      )
    );

const readAloudScore = (
  run: BenchmarkRun,
  judged?: JudgedTurn[]
): CategoryScore | null => {
  const reverb = run.reverb;
  if (!reverb) return null;
  const texts = reverb.texts.length;
  const passed = reverb.texts.filter((text) => !text.error).length;
  if (reverb.status === 'error') {
    return {
      id: 'readAloud',
      title: categoryTitle('readAloud'),
      passed,
      judged: texts,
      percent: 0,
      models: [],
    };
  }
  const score = gateScore(run, judged).parts.reverbScore;
  if (reverb.status !== 'ok' || score === null) return null;
  return {
    id: 'readAloud',
    title: categoryTitle('readAloud'),
    passed,
    judged: texts,
    percent: score,
    models: [],
  };
};

export const categoryScores = (
  run: BenchmarkRun,
  judged: JudgedTurn[] = judgedTurnsOf(run)
): CategoryScore[] => {
  const tallies = new Map<CategoryId, Map<string, Tally>>();
  for (const turn of judged) {
    for (const id of categoriesOfTurn(turn.scenario, turn.index)) {
      const byModel = tallies.get(id) ?? new Map<string, Tally>();
      const tally = byModel.get(turn.model) ?? { passed: 0, judged: 0 };
      tally.judged += 1;
      if (turn.passed) tally.passed += 1;
      byModel.set(turn.model, tally);
      tallies.set(id, byModel);
    }
  }
  const scored = CATEGORY_DEFINITIONS.flatMap(({ id, title }) => {
    const byModel = tallies.get(id);
    if (!byModel) return [];
    const models = [...byModel].map(([modelName, tally]) => ({
      modelName,
      ...tally,
      percent: percentOf(tally),
    }));
    const total = models.reduce(
      (sum, model) => ({
        passed: sum.passed + model.passed,
        judged: sum.judged + model.judged,
      }),
      { passed: 0, judged: 0 }
    );
    return [{ id, title, ...total, percent: percentOf(total), models }];
  });
  const readAloud = readAloudScore(run, judged);
  if (!readAloud) return scored;
  const order = CATEGORY_DEFINITIONS.map((definition) => definition.id);
  return [...scored, readAloud].sort(
    (a, b) => order.indexOf(a.id) - order.indexOf(b.id)
  );
};
