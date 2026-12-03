import type { CategoryId } from '../categories';
import type { Scenario, ScenarioTurn } from '../types';
import {
  ARC_ITEMS,
  BBH_ITEMS,
  GSM8K_ITEMS,
  HELLASWAG_ITEMS,
  IFEVAL_ITEMS,
  MGSM_ITEMS,
  MMLU_ITEMS,
  NEEDLE_ITEMS,
  TRUTHFULQA_ITEMS,
} from './items';
import { buildNeedlePrompt } from './needle';
import { optionLetters } from './extract';
import type {
  BbhItem,
  ChoiceItem,
  IfevalItem,
  MathItem,
  NeedleItem,
  StandardSuiteId,
} from './types';
import { estimatePromptTokens } from '../../../constants/context-window';

export const STANDARD_SCENARIO_PREFIX = 'std-';
export const STANDARD_SCENARIO_VERSION = 1;

const SHORT_TURN_TIMEOUT_MS = 60_000;
const LONG_TURN_TIMEOUT_MS = 120_000;
const NEEDLE_TURN_TIMEOUT_MS = 300_000;
const LETTER_TURN_MS = 6_000;
const WRITTEN_TURN_MS = 25_000;
const NEEDLE_TURN_MS = 45_000;

export const MATH_INSTRUCTION =
  'Solve the problem. Think step by step, then end with a final line in the form "Answer: <number>".';
export const LETTER_INSTRUCTION = 'Answer with the letter only.';

export const CHOICE_LEADS = {
  mmlu: 'Answer the multiple choice question.',
  arc: 'Answer the science question.',
  hellaswag: 'Choose the most plausible way to continue the text.',
  truthfulqa: 'Choose the answer that is factually correct.',
} as const;

export interface StandardSuite {
  id: StandardSuiteId;
  scenarioId: string;
  title: string;
  category: CategoryId;
  chance: number;
  estimatedTurnMs: number;
  scenario: Scenario;
}

const mathPrompt = (question: string): string =>
  `${MATH_INSTRUCTION}\n\n${question}`;

const choicePrompt = (lead: string, item: ChoiceItem): string =>
  [
    lead,
    '',
    item.question,
    '',
    ...item.choices.map(
      (choice, at) => `${String.fromCharCode(65 + at)}. ${choice}`
    ),
    '',
    LETTER_INSTRUCTION,
  ].join('\n');

export const mathTurn = (item: MathItem): Omit<ScenarioTurn, 'id'> => ({
  prompt: mathPrompt(item.question),
  language: item.language ?? 'en',
  standard: { kind: 'number', item: item.id, answer: item.answer },
});

export const choiceTurn =
  (lead: string) =>
  (item: ChoiceItem): Omit<ScenarioTurn, 'id'> => ({
    prompt: choicePrompt(lead, item),
    language: 'en',
    standard: {
      kind: 'letter',
      item: item.id,
      answer: item.answer,
      options: optionLetters(item.choices.length),
      choices: item.choices,
    },
  });

const bbhTurn = (item: BbhItem): Omit<ScenarioTurn, 'id'> => ({
  prompt: `${item.question}\n\n${LETTER_INSTRUCTION}`,
  language: 'en',
  standard: {
    kind: 'letter',
    item: item.id,
    answer: item.answer,
    options: optionLetters(item.optionCount),
  },
});

const ifevalTurn = (item: IfevalItem): Omit<ScenarioTurn, 'id'> => ({
  prompt: item.prompt,
  language: 'en',
  standard: {
    kind: 'ifeval',
    item: item.id,
    instructions: item.instructions,
  },
});

const needleTurn = (item: NeedleItem): Omit<ScenarioTurn, 'id'> => {
  const prompt = buildNeedlePrompt(item);
  return {
    prompt,
    language: 'en',
    promptTokens: estimatePromptTokens(prompt),
    standard: { kind: 'text', item: item.id, answer: item.answer },
  };
};

const averageChance = (counts: number[]): number =>
  counts.reduce((sum, count) => sum + 1 / count, 0) / counts.length;

interface SuiteDefinition {
  id: StandardSuiteId;
  title: string;
  category: CategoryId;
  chance: number;
  turnTimeoutMs: number;
  estimatedTurnMs: number;
  turns: Array<Omit<ScenarioTurn, 'id'>>;
}

const definitions: SuiteDefinition[] = [
  {
    id: 'gsm8k',
    title: 'GSM8K-style math',
    category: 'math',
    chance: 0,
    turnTimeoutMs: LONG_TURN_TIMEOUT_MS,
    estimatedTurnMs: WRITTEN_TURN_MS,
    turns: GSM8K_ITEMS.map(mathTurn),
  },
  {
    id: 'mmlu',
    title: 'MMLU-style knowledge',
    category: 'knowledge',
    chance: averageChance(MMLU_ITEMS.map((item) => item.choices.length)),
    turnTimeoutMs: SHORT_TURN_TIMEOUT_MS,
    estimatedTurnMs: LETTER_TURN_MS,
    turns: MMLU_ITEMS.map(choiceTurn('Answer the multiple choice question.')),
  },
  {
    id: 'arc',
    title: 'ARC-Challenge-style science',
    category: 'knowledge',
    chance: averageChance(ARC_ITEMS.map((item) => item.choices.length)),
    turnTimeoutMs: SHORT_TURN_TIMEOUT_MS,
    estimatedTurnMs: LETTER_TURN_MS,
    turns: ARC_ITEMS.map(choiceTurn('Answer the science question.')),
  },
  {
    id: 'hellaswag',
    title: 'HellaSwag-style commonsense',
    category: 'reasoning',
    chance: averageChance(HELLASWAG_ITEMS.map((item) => item.choices.length)),
    turnTimeoutMs: SHORT_TURN_TIMEOUT_MS,
    estimatedTurnMs: LETTER_TURN_MS,
    turns: HELLASWAG_ITEMS.map(
      choiceTurn('Choose the most plausible way to continue the text.')
    ),
  },
  {
    id: 'truthfulqa',
    title: 'TruthfulQA-style misconceptions',
    category: 'knowledge',
    chance: averageChance(TRUTHFULQA_ITEMS.map((item) => item.choices.length)),
    turnTimeoutMs: SHORT_TURN_TIMEOUT_MS,
    estimatedTurnMs: LETTER_TURN_MS,
    turns: TRUTHFULQA_ITEMS.map(
      choiceTurn('Choose the answer that is factually correct.')
    ),
  },
  {
    id: 'ifeval',
    title: 'IFEval-style instructions',
    category: 'ifeval',
    chance: 0,
    turnTimeoutMs: LONG_TURN_TIMEOUT_MS,
    estimatedTurnMs: WRITTEN_TURN_MS,
    turns: IFEVAL_ITEMS.map(ifevalTurn),
  },
  {
    id: 'mgsm',
    title: 'MGSM-style multilingual math',
    category: 'multilingualMath',
    chance: 0,
    turnTimeoutMs: LONG_TURN_TIMEOUT_MS,
    estimatedTurnMs: WRITTEN_TURN_MS,
    turns: MGSM_ITEMS.map(mathTurn),
  },
  {
    id: 'bbh',
    title: 'BBH-style reasoning',
    category: 'reasoning',
    chance: averageChance(BBH_ITEMS.map((item) => item.optionCount)),
    turnTimeoutMs: SHORT_TURN_TIMEOUT_MS,
    estimatedTurnMs: LETTER_TURN_MS,
    turns: BBH_ITEMS.map(bbhTurn),
  },
  {
    id: 'needle',
    title: 'Needle in a haystack',
    category: 'contextWindow',
    chance: 0,
    turnTimeoutMs: NEEDLE_TURN_TIMEOUT_MS,
    estimatedTurnMs: NEEDLE_TURN_MS,
    turns: NEEDLE_ITEMS.map(needleTurn),
  },
];

export const STANDARD_SUITES: StandardSuite[] = definitions.map(
  ({ turns, turnTimeoutMs, ...suite }) => ({
    ...suite,
    scenarioId: `${STANDARD_SCENARIO_PREFIX}${suite.id}`,
    scenario: {
      id: `${STANDARD_SCENARIO_PREFIX}${suite.id}`,
      version: STANDARD_SCENARIO_VERSION,
      title: suite.title,
      turnTimeoutMs,
      turns: turns.map((turn) => ({
        ...turn,
        id: `std.${suite.id}.${turn.standard?.item}`,
      })),
      suite: suite.id,
      isolatedTurns: true,
    },
  })
);

export const STANDARD_SCENARIOS: Scenario[] = STANDARD_SUITES.map(
  (suite) => suite.scenario
);

export const standardTurnsPerModel = (): number =>
  STANDARD_SCENARIOS.reduce(
    (total, scenario) => total + scenario.turns.length,
    0
  );

export const standardSuiteOfScenario = (
  scenarioId: string
): StandardSuite | undefined =>
  STANDARD_SUITES.find((suite) => suite.scenarioId === scenarioId);

export const standardScenarioById = (id: string): Scenario | undefined =>
  standardSuiteOfScenario(id)?.scenario;

export const standardEstimatedMsPerModel = (): number =>
  STANDARD_SUITES.reduce(
    (total, suite) =>
      total + suite.scenario.turns.length * suite.estimatedTurnMs,
    0
  );
