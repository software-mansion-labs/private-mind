import { findScenario } from './modePlan';
import { DEV_BENCHMARK_SCENARIOS } from './scenarios';
import { gateScore, type JudgedTurn } from './score';
import { tallyOfScenario } from './standard/results';
import { STANDARD_SUITES } from './standard/suites';
import type { BenchmarkRun, ModelResult } from './types';
import {
  BASE_VARIANT_IDS,
  variantIdsOf,
  variantKindOf,
  variantLabel,
  variantScenariosOf,
  type VariantKind,
} from './variants';

export type CategoryId =
  | 'chat'
  | 'languages'
  | 'instructions'
  | 'math'
  | 'knowledge'
  | 'reasoning'
  | 'ifeval'
  | 'multilingualMath'
  | 'web'
  | 'documents'
  | 'context'
  | 'contextWindow'
  | 'robustness'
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
  { id: 'math', title: 'Math' },
  { id: 'knowledge', title: 'Knowledge' },
  { id: 'reasoning', title: 'Reasoning' },
  { id: 'ifeval', title: 'Instruction following (IFEval)' },
  { id: 'multilingualMath', title: 'Multilingual math' },
  { id: 'contextWindow', title: 'Context window' },
  { id: 'robustness', title: 'Robustness' },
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
  ...Object.fromEntries(
    STANDARD_SUITES.map((suite) => [suite.scenarioId, suite.category])
  ),
};

const BASE_LANGUAGE = 'en';
const FULL_PERCENT = 100;

export const categoryTitle = (id: CategoryId): string =>
  CATEGORY_DEFINITIONS.find((definition) => definition.id === id)?.title ?? id;

export const categoryOfScenario = (scenarioId: string): CategoryId | null =>
  SCENARIO_CATEGORIES[scenarioId] ?? null;

export const categoryOfScenarioTitle = (title: string): CategoryId | null => {
  const scenario =
    DEV_BENCHMARK_SCENARIOS.find((item) => item.title === title) ??
    STANDARD_SUITES.find((suite) => suite.title === title)?.scenario;
  return scenario ? categoryOfScenario(scenario.id) : null;
};

const languageOfTurn = (scenarioId: string, index: number): string | null =>
  findScenario(scenarioId)?.turns[index]?.language ?? null;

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

export interface VariantScore {
  id: string;
  label: string;
  passed: number;
  judged: number;
  percent: number;
  peakMemoryBytes: number | null;
  ttftMs: number | null;
}

export interface CategoryScore {
  id: CategoryId;
  title: string;
  passed: number;
  judged: number;
  percent: number;
  models: CategoryModelScore[];
  variants?: VariantScore[];
  fragileTurns?: number;
}

interface Tally {
  passed: number;
  judged: number;
}

const percentOf = ({ passed, judged }: Tally): number =>
  (FULL_PERCENT * passed) / judged;

const judgedTurnsOfScenarios = (
  model: ModelResult,
  scenarios: ModelResult['scenarios']
): JudgedTurn[] =>
  scenarios.flatMap((scenario) =>
    scenario.turns.map((turn) => ({
      model: model.modelName,
      scenario: scenario.scenarioId,
      index: turn.index,
      passed: turn.verdict !== 'fail',
      ...(scenario.variant ? { variant: scenario.variant } : {}),
    }))
  );

export const judgedTurnsOf = (run: BenchmarkRun): JudgedTurn[] =>
  run.models
    .filter((model) => !model.skippedReason)
    .flatMap((model) => [
      ...judgedTurnsOfScenarios(model, model.scenarios),
      ...judgedTurnsOfScenarios(model, model.variantScenarios ?? []),
    ]);

interface VariantTurn {
  model: string;
  scenario: string;
  index: number;
  variant: string;
  passed: boolean;
  ttftMs: number | null;
}

const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const KINDS: VariantKind[] = ['context', 'temperature'];

const KIND_CATEGORY: Record<VariantKind, CategoryId> = {
  context: 'contextWindow',
  temperature: 'robustness',
};

const turnKey = (
  model: string,
  scenario: string,
  index: number,
  variant: string
): string => `${model}|${scenario}|${index}|${variant}`;

const variantTurnsOf = (
  run: BenchmarkRun,
  kind: VariantKind,
  judged?: JudgedTurn[]
): VariantTurn[] => {
  const verdicts = judged
    ? new Map(
        judged.map((turn) => [
          turnKey(turn.model, turn.scenario, turn.index, turn.variant ?? ''),
          turn.passed,
        ])
      )
    : null;
  const ids = variantIdsOf(run.models).filter(
    (id) => variantKindOf(id) === kind
  );
  if (ids.length === 0) return [];
  const all = [BASE_VARIANT_IDS[kind], ...ids];
  return run.models
    .filter((model) => !model.skippedReason && !model.loadError)
    .flatMap((model) =>
      all.flatMap((variant) =>
        variantScenariosOf(model, variant).flatMap((scenario) =>
          scenario.turns.flatMap((turn): VariantTurn[] => {
            const baseKey = variant === BASE_VARIANT_IDS[kind];
            const passed = verdicts
              ? verdicts.get(
                  turnKey(
                    model.modelName,
                    scenario.scenarioId,
                    turn.index,
                    baseKey ? '' : variant
                  )
                )
              : turn.verdict !== 'fail';
            if (passed === undefined) return [];
            const ttft = turn.attempts.at(-1)?.timings.ttftMs ?? null;
            return [
              {
                model: model.modelName,
                scenario: scenario.scenarioId,
                index: turn.index,
                variant,
                passed,
                ttftMs: ttft && ttft > 0 ? ttft : null,
              },
            ];
          })
        )
      )
    );
};

const memoryOf = (run: BenchmarkRun, variant: string): number | null =>
  median(
    run.models.flatMap((model) => {
      const bytes =
        variant === BASE_VARIANT_IDS.context ||
        variant === BASE_VARIANT_IDS.temperature
          ? model.speed?.peakMemoryBytes
          : model.variantPeakMemory?.[variant];
      return bytes && bytes > 0 ? [bytes] : [];
    })
  );

const tallyOf = (turns: VariantTurn[]): Tally => ({
  passed: turns.filter((turn) => turn.passed).length,
  judged: turns.length,
});

const variantScoresOf = (
  run: BenchmarkRun,
  turns: VariantTurn[],
  kind: VariantKind
): VariantScore[] => {
  const ids = [
    BASE_VARIANT_IDS[kind],
    ...variantIdsOf(run.models).filter((id) => variantKindOf(id) === kind),
  ];
  return ids.flatMap((id) => {
    const own = turns.filter((turn) => turn.variant === id);
    if (own.length === 0) return [];
    const tally = tallyOf(own);
    return [
      {
        id,
        label: variantLabel(id),
        ...tally,
        percent: percentOf(tally),
        peakMemoryBytes: memoryOf(run, id),
        ttftMs: median(
          own.flatMap((turn) => (turn.ttftMs ? [turn.ttftMs] : []))
        ),
      },
    ];
  });
};

const fragileCount = (turns: VariantTurn[]): number => {
  const byTurn = new Map<string, boolean[]>();
  for (const turn of turns) {
    const key = `${turn.model}|${turn.scenario}|${turn.index}`;
    byTurn.set(key, [...(byTurn.get(key) ?? []), turn.passed]);
  }
  return [...byTurn.values()].filter(
    (results) => results.length > 1 && results.filter(Boolean).length === 1
  ).length;
};

const variantCategories = (
  run: BenchmarkRun,
  judged?: JudgedTurn[]
): CategoryScore[] =>
  KINDS.flatMap((kind) => {
    const turns = variantTurnsOf(run, kind, judged);
    if (turns.length === 0) return [];
    const id = KIND_CATEGORY[kind];
    const total = tallyOf(turns);
    const names = [...new Set(turns.map((turn) => turn.model))];
    return [
      {
        id,
        title: categoryTitle(id),
        ...total,
        percent: percentOf(total),
        models: names.map((modelName) => {
          const tally = tallyOf(
            turns.filter((turn) => turn.model === modelName)
          );
          return { modelName, ...tally, percent: percentOf(tally) };
        }),
        variants: variantScoresOf(run, turns, kind),
        ...(kind === 'temperature'
          ? { fragileTurns: fragileCount(turns) }
          : {}),
      },
    ];
  });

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

const standardTallies = (
  run: BenchmarkRun
): Map<CategoryId, Map<string, Tally>> => {
  const byCategory = new Map<CategoryId, Map<string, Tally>>();
  for (const model of run.models) {
    if (model.skippedReason || model.loadError) continue;
    for (const scenario of model.standardScenarios ?? []) {
      const category = categoryOfScenario(scenario.scenarioId);
      if (!category) continue;
      const { correct, judged } = tallyOfScenario(scenario);
      if (judged === 0) continue;
      const byModel = byCategory.get(category) ?? new Map<string, Tally>();
      const tally = byModel.get(model.modelName) ?? { passed: 0, judged: 0 };
      byModel.set(model.modelName, {
        passed: tally.passed + correct,
        judged: tally.judged + judged,
      });
      byCategory.set(category, byModel);
    }
  }
  return byCategory;
};

const addTallies = (
  models: CategoryModelScore[],
  incoming: Map<string, Tally>
): CategoryModelScore[] => {
  const merged = new Map(models.map((model) => [model.modelName, model]));
  for (const [modelName, tally] of incoming) {
    const own = merged.get(modelName);
    const passed = (own?.passed ?? 0) + tally.passed;
    const judged = (own?.judged ?? 0) + tally.judged;
    merged.set(modelName, {
      modelName,
      passed,
      judged,
      percent: percentOf({ passed, judged }),
    });
  }
  return [...merged.values()];
};

const withStandardResults = (
  scores: CategoryScore[],
  run: BenchmarkRun
): CategoryScore[] => {
  const result = [...scores];
  for (const [id, byModel] of standardTallies(run)) {
    const at = result.findIndex((score) => score.id === id);
    const models = addTallies(at < 0 ? [] : result[at]!.models, byModel);
    const total = models.reduce(
      (sum, model) => ({
        passed: sum.passed + model.passed,
        judged: sum.judged + model.judged,
      }),
      { passed: 0, judged: 0 }
    );
    const merged: CategoryScore = {
      ...(at < 0 ? { id, title: categoryTitle(id) } : result[at]!),
      ...total,
      percent: percentOf(total),
      models,
    };
    if (at < 0) result.push(merged);
    else result[at] = merged;
  }
  return result;
};

const CATEGORY_ORDER = CATEGORY_DEFINITIONS.map((definition) => definition.id);

export const standardCategoryScores = (run: BenchmarkRun): CategoryScore[] =>
  withStandardResults([], run).sort(
    (a, b) => CATEGORY_ORDER.indexOf(a.id) - CATEGORY_ORDER.indexOf(b.id)
  );

export const categoryScores = (
  run: BenchmarkRun,
  judged: JudgedTurn[] = judgedTurnsOf(run)
): CategoryScore[] => {
  const tallies = new Map<CategoryId, Map<string, Tally>>();
  for (const turn of judged) {
    if (turn.variant) continue;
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
  const extras = [
    readAloudScore(run, judged),
    ...variantCategories(run, judged),
  ].filter((category): category is CategoryScore => category !== null);
  return withStandardResults([...scored, ...extras], run).sort(
    (a, b) => CATEGORY_ORDER.indexOf(a.id) - CATEGORY_ORDER.indexOf(b.id)
  );
};
