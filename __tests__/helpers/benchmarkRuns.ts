import { DEV_BENCHMARK_SCENARIOS } from '../../utils/devBenchmark/scenarios';
import type {
  BenchmarkRun,
  ModelResult,
  ReverbResult,
  TurnResult,
  Verdict,
} from '../../utils/devBenchmark/types';

export const attemptOf = (verdict: Verdict, tokPerS = 20, ttftMs = 400) => ({
  raw: 'a',
  tidied: 'a',
  final: 'a',
  retries: [],
  generationError: null,
  timings: { ttftMs, tokPerS, turnMs: 5000 },
  systemChars: 1,
  promptMessages: 1,
  findings:
    verdict === 'pass'
      ? []
      : [
          {
            check: 'cut-off' as const,
            severity: verdict,
            expected: 'a finished answer',
            actual: 'ends mid-sentence',
          },
        ],
});

export const modelOf = (
  name: string,
  failingScenarios: string[] = [],
  tokPerS = 20
): ModelResult => ({
  modelId:
    [...name].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7) % 100000,
  modelName: name,
  modelSizeGB: 1,
  verdict: failingScenarios.length ? 'fail' : 'pass',
  loadMs: 1000,
  speed: { tokPerS, ttftMs: 400, peakMemoryBytes: 1024 ** 3 },
  scenarios: DEV_BENCHMARK_SCENARIOS.map((scenario) => {
    const verdict: Verdict = failingScenarios.includes(scenario.id)
      ? 'fail'
      : 'pass';
    const turns: TurnResult[] = scenario.turns.map((turn, index) => ({
      index,
      prompt: turn.prompt,
      verdict,
      attempts: [attemptOf(verdict, tokPerS)],
    }));
    return {
      scenarioId: scenario.id,
      title: scenario.title,
      verdict,
      turns,
    };
  }),
});

export const reverbOk: ReverbResult = {
  status: 'ok',
  chatModel: 'Model A',
  quality: 'balanced',
  speed: 1,
  memoryMetric: null,
  texts: [],
  aggregate: {
    synthesisMs: 1000,
    audioSeconds: 4,
    realTimeFactor: 0.25,
    medianRealTimeFactor: 0.25,
    medianTimeToFirstAudioMs: 500,
  },
};

export const runOf = (
  overrides: Partial<BenchmarkRun> = {},
  models: ModelResult[] = [
    modelOf('Model A'),
    modelOf('Model B', ['web-topic-switch']),
  ]
): BenchmarkRun => ({
  schemaVersion: 3,
  scoreVersion: 2,
  scenarioSetVersion: 2,
  webSource: 'fixture',
  startedAt: '2026-12-02T10:00:00.000Z',
  finishedAt: '2026-12-02T11:00:00.000Z',
  status: 'finished',
  appVersion: '1.4.3',
  build: '5',
  mode: 'full',
  device: {
    id: 'device-a',
    name: 'Pixel 9',
    platform: 'android',
    osVersion: '16',
    ramGB: 12,
  },
  simulator: false,
  models,
  reverb: reverbOk,
  ...overrides,
});

export const variantResultsOf = (
  variant: string,
  scenarioIds: string[],
  failing: Array<{ scenario: string; index: number }> = [],
  ttftMs = 400
) =>
  scenarioIds.flatMap((scenarioId) => {
    const definition = DEV_BENCHMARK_SCENARIOS.find(
      (scenario) => scenario.id === scenarioId
    );
    if (!definition) return [];
    const turns: TurnResult[] = definition.turns.map((turn, index) => {
      const verdict: Verdict = failing.some(
        (item) => item.scenario === scenarioId && item.index === index
      )
        ? 'fail'
        : 'pass';
      return {
        index,
        prompt: turn.prompt,
        verdict,
        attempts: [attemptOf(verdict, 20, ttftMs)],
      };
    });
    return [
      {
        scenarioId,
        title: definition.title,
        variant,
        verdict: 'pass' as Verdict,
        turns,
      },
    ];
  });

export const wideModelOf = (
  name: string,
  variants: Array<{
    id: string;
    scenarios: string[];
    failing?: Array<{ scenario: string; index: number }>;
    peakMemoryBytes?: number;
    ttftMs?: number;
  }>
): ModelResult => {
  const base = modelOf(name);
  const variantScenarios = variants.flatMap((variant) =>
    variantResultsOf(
      variant.id,
      variant.scenarios,
      variant.failing,
      variant.ttftMs
    )
  );
  return {
    ...base,
    variantScenarios,
    variantTurnsPlanned: variantScenarios.reduce(
      (total, scenario) => total + scenario.turns.length,
      0
    ),
    variantPeakMemory: Object.fromEntries(
      variants.flatMap((variant) =>
        variant.peakMemoryBytes ? [[variant.id, variant.peakMemoryBytes]] : []
      )
    ),
  };
};
