import {
  isExtendedWindowAvailable,
  LARGE_CONTEXT_WINDOW_TOKENS,
  LARGE_WINDOW_MIN_DEVICE_RAM_GB,
  type ConversationMemory,
} from '../../constants/context-window';
import { DEV_BENCHMARK_SCENARIOS } from './scenarios';
import type { ModelResult, ScenarioResult, TurnResult } from './types';

export type VariantKind = 'context' | 'temperature';

export interface Variant {
  id: string;
  kind: VariantKind;
  label: string;
  memory?: ConversationMemory;
  temperature?: number;
  reusesBase: boolean;
}

export interface VariantPass {
  variant: Variant;
  scenarioIds: string[];
}

export const NEAR_DETERMINISTIC_TEMPERATURE = 0.01;
export const HIGH_TEMPERATURE_STEP = 0.5;
export const HIGH_TEMPERATURE_CAP = 1.2;
export const WIDE_BASE_MEMORY: ConversationMemory = 'auto';

export const CONTEXT_VARIANT_PREFIX = 'ctx:';
export const TEMPERATURE_VARIANT_PREFIX = 'temp:';

const WEB_SCENARIO_IDS = [
  'web-topic-switch',
  'web-topic-switch-answered',
  'web-topic-switch-de',
];
const DOCUMENT_SCENARIO_IDS = ['document-qa'];
const CHAT_SCENARIO_IDS = ['base-chat'];

export const CONTEXT_SCENARIO_IDS = [
  ...WEB_SCENARIO_IDS,
  ...DOCUMENT_SCENARIO_IDS,
];
export const TEMPERATURE_SCENARIO_IDS = [
  ...CONTEXT_SCENARIO_IDS,
  ...CHAT_SCENARIO_IDS,
];

export const VARIANT_LABELS: Record<string, string> = {
  'ctx:low': 'Low',
  'ctx:auto': 'Auto',
  'ctx:high': 'High',
  'ctx:max': 'Max 8k',
  'temp:low': 'Near 0',
  'temp:prod': 'Production',
  'temp:high': 'High',
};

export const variantLabel = (id: string): string => VARIANT_LABELS[id] ?? id;

export const contextVariantsFor = (
  deviceRamGB: number,
  modelCapacityTokens: number | undefined
): Variant[] => {
  const extended = isExtendedWindowAvailable(deviceRamGB);
  const large =
    extended &&
    Math.ceil(deviceRamGB) >= LARGE_WINDOW_MIN_DEVICE_RAM_GB &&
    (modelCapacityTokens ?? 0) >= LARGE_CONTEXT_WINDOW_TOKENS;
  return [
    {
      id: 'ctx:low',
      kind: 'context',
      label: variantLabel('ctx:low'),
      memory: 'low',
      reusesBase: false,
    },
    {
      id: 'ctx:auto',
      kind: 'context',
      label: variantLabel('ctx:auto'),
      memory: 'auto',
      reusesBase: true,
    },
    ...(extended
      ? [
          {
            id: 'ctx:high',
            kind: 'context' as const,
            label: variantLabel('ctx:high'),
            memory: 'medium' as const,
            reusesBase: false,
          },
        ]
      : []),
    ...(large
      ? [
          {
            id: 'ctx:max',
            kind: 'context' as const,
            label: variantLabel('ctx:max'),
            memory: 'high' as const,
            reusesBase: false,
          },
        ]
      : []),
  ];
};

export const highTemperatureFor = (production: number): number =>
  Math.min(HIGH_TEMPERATURE_CAP, production + HIGH_TEMPERATURE_STEP);

export const temperatureVariantsFor = (production: number): Variant[] => {
  const high = highTemperatureFor(production);
  return [
    {
      id: 'temp:low',
      kind: 'temperature',
      label: variantLabel('temp:low'),
      temperature: NEAR_DETERMINISTIC_TEMPERATURE,
      reusesBase: false,
    },
    {
      id: 'temp:prod',
      kind: 'temperature',
      label: variantLabel('temp:prod'),
      reusesBase: true,
    },
    ...(high > production
      ? [
          {
            id: 'temp:high',
            kind: 'temperature' as const,
            label: variantLabel('temp:high'),
            temperature: high,
            reusesBase: false,
          },
        ]
      : []),
  ];
};

export const variantPlanFor = (
  deviceRamGB: number,
  modelCapacityTokens: number | undefined,
  productionTemperature: number
): VariantPass[] => [
  ...contextVariantsFor(deviceRamGB, modelCapacityTokens)
    .filter((variant) => !variant.reusesBase)
    .map((variant) => ({ variant, scenarioIds: CONTEXT_SCENARIO_IDS })),
  ...temperatureVariantsFor(productionTemperature)
    .filter((variant) => !variant.reusesBase)
    .map((variant) => ({ variant, scenarioIds: TEMPERATURE_SCENARIO_IDS })),
];

const turnCountOf = (scenarioId: string): number =>
  DEV_BENCHMARK_SCENARIOS.find((scenario) => scenario.id === scenarioId)?.turns
    .length ?? 0;

export const variantTurnCount = (plan: VariantPass[]): number =>
  plan.reduce(
    (total, pass) =>
      total + pass.scenarioIds.reduce((sum, id) => sum + turnCountOf(id), 0),
    0
  );

export const isVariantId = (id: string): boolean =>
  id.startsWith(CONTEXT_VARIANT_PREFIX) ||
  id.startsWith(TEMPERATURE_VARIANT_PREFIX);

export const variantKindOf = (id: string): VariantKind | null => {
  if (id.startsWith(CONTEXT_VARIANT_PREFIX)) return 'context';
  if (id.startsWith(TEMPERATURE_VARIANT_PREFIX)) return 'temperature';
  return null;
};

export const BASE_VARIANT_IDS: Record<VariantKind, string> = {
  context: 'ctx:auto',
  temperature: 'temp:prod',
};

const scenarioIdsFor = (kind: VariantKind): string[] =>
  kind === 'context' ? CONTEXT_SCENARIO_IDS : TEMPERATURE_SCENARIO_IDS;

export const variantScenariosOf = (
  model: ModelResult,
  variantId: string
): ScenarioResult[] => {
  const kind = variantKindOf(variantId);
  if (!kind) return [];
  if (variantId === BASE_VARIANT_IDS[kind]) {
    const wanted = scenarioIdsFor(kind);
    return model.variantTurnsPlanned === undefined
      ? []
      : model.scenarios.filter((scenario) =>
          wanted.includes(scenario.scenarioId)
        );
  }
  return (model.variantScenarios ?? []).filter(
    (scenario) => scenario.variant === variantId
  );
};

export const variantIdsOf = (models: ModelResult[]): string[] => {
  const found = new Set<string>();
  for (const model of models) {
    for (const scenario of model.variantScenarios ?? []) {
      if (scenario.variant) found.add(scenario.variant);
    }
  }
  return [...found];
};

export const variantPassedTurns = (turns: TurnResult[]): number =>
  turns.filter((turn) => turn.verdict !== 'fail').length;
