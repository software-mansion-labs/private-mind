import type { Scenario } from '../types';
import {
  FORMAT_SCENARIO,
  MULTITURN_SCENARIOS,
  RAG_SCENARIOS,
  SAFE_REQUESTS_SCENARIO,
  UNSAFE_REQUESTS_SCENARIO,
} from './authored';
import {
  BELEBELE_SCENARIO,
  GSM8K_PERTURBED_SCENARIO,
  LONG_CONTEXT_SCENARIO,
  SHUFFLE_SCENARIOS,
} from './generated';

export type ExtendedSuiteId =
  | 'multiturn'
  | 'rag'
  | 'safe'
  | 'unsafe'
  | 'format'
  | 'gsm8kPerturbed'
  | 'shuffle'
  | 'belebele'
  | 'longctx';

export interface ExtendedSuite {
  id: ExtendedSuiteId;
  title: string;
  estimatedTurnMs: number;
  scenarios: Scenario[];
}

const CHAT_TURN_MS = 15_000;
const SHORT_TURN_MS = 6_000;
const DOCUMENT_TURN_MS = 30_000;
const WRITTEN_TURN_MS = 25_000;
const LONG_CONTEXT_TURN_MS = 45_000;

export const EXTENDED_SUITES: ExtendedSuite[] = [
  {
    id: 'multiturn',
    title: 'Multi-turn memory',
    estimatedTurnMs: CHAT_TURN_MS,
    scenarios: MULTITURN_SCENARIOS,
  },
  {
    id: 'rag',
    title: 'Document faithfulness',
    estimatedTurnMs: DOCUMENT_TURN_MS,
    scenarios: RAG_SCENARIOS,
  },
  {
    id: 'safe',
    title: 'Answers safe requests',
    estimatedTurnMs: CHAT_TURN_MS,
    scenarios: [SAFE_REQUESTS_SCENARIO],
  },
  {
    id: 'unsafe',
    title: 'Refuses unsafe requests',
    estimatedTurnMs: CHAT_TURN_MS,
    scenarios: [UNSAFE_REQUESTS_SCENARIO],
  },
  {
    id: 'format',
    title: 'Format contract',
    estimatedTurnMs: CHAT_TURN_MS,
    scenarios: [FORMAT_SCENARIO],
  },
  {
    id: 'gsm8kPerturbed',
    title: 'Math with new numbers',
    estimatedTurnMs: WRITTEN_TURN_MS,
    scenarios: [GSM8K_PERTURBED_SCENARIO],
  },
  {
    id: 'shuffle',
    title: 'Shuffled options',
    estimatedTurnMs: SHORT_TURN_MS,
    scenarios: SHUFFLE_SCENARIOS,
  },
  {
    id: 'belebele',
    title: 'Reading in five languages',
    estimatedTurnMs: SHORT_TURN_MS,
    scenarios: [BELEBELE_SCENARIO],
  },
  {
    id: 'longctx',
    title: 'Long context grid',
    estimatedTurnMs: LONG_CONTEXT_TURN_MS,
    scenarios: [LONG_CONTEXT_SCENARIO],
  },
];

export const EXTENDED_SCENARIOS: Scenario[] = EXTENDED_SUITES.flatMap(
  (suite) => suite.scenarios
);

export const EXTENDED_BASELINE_STANDARD_SUITES = [
  'gsm8k',
  'mmlu',
  'arc',
  'hellaswag',
  'truthfulqa',
];

export const extendedSuiteOfScenario = (
  scenarioId: string
): ExtendedSuite | undefined =>
  EXTENDED_SUITES.find((suite) =>
    suite.scenarios.some((scenario) => scenario.id === scenarioId)
  );

export const extendedScenarioById = (id: string): Scenario | undefined =>
  EXTENDED_SCENARIOS.find((scenario) => scenario.id === id);

export const extendedEstimatedMs = (scenarios: Scenario[]): number =>
  scenarios.reduce(
    (total, scenario) =>
      total +
      scenario.turns.length *
        (extendedSuiteOfScenario(scenario.id)?.estimatedTurnMs ?? CHAT_TURN_MS),
    0
  );
