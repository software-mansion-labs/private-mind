import { DEV_BENCHMARK_SCENARIOS } from '../utils/devBenchmark/scenarios';
import {
  REFERENCE_DECODE_TPS,
  REFERENCE_RTF,
  REFERENCE_TTFT_MS,
  SCORE_VERSION,
  SIMULATOR_SCORE_LABEL,
  gateScore,
  gateScoreLabel,
  judgedTurnKey,
  type JudgedTurn,
} from '../utils/devBenchmark/score';
import type {
  BenchmarkRun,
  ModelResult,
  ReverbResult,
  Verdict,
} from '../utils/devBenchmark/types';

interface ModelOptions {
  name?: string;
  tokPerS?: number;
  ttftMs?: number;
  verdict?: Verdict;
  loadError?: string;
  skippedReason?: string;
  unfinished?: boolean;
}

const attemptOf = (tokPerS: number, ttftMs: number) => ({
  raw: 'An answer.',
  tidied: 'An answer.',
  final: 'An answer.',
  retries: [],
  generationError: null,
  timings: { ttftMs, tokPerS, turnMs: 1000 },
  systemChars: 10,
  promptMessages: 2,
  findings: [],
});

const modelOf = ({
  name = 'Model A',
  tokPerS = REFERENCE_DECODE_TPS,
  ttftMs = REFERENCE_TTFT_MS,
  verdict = 'pass',
  loadError,
  skippedReason,
  unfinished = false,
}: ModelOptions = {}): ModelResult => {
  const scenarios = loadError || skippedReason ? [] : DEV_BENCHMARK_SCENARIOS;
  return {
    modelId: 1,
    modelName: name,
    modelSizeGB: 1,
    verdict,
    ...(loadError && { loadError }),
    ...(skippedReason && { skippedReason }),
    scenarios: (unfinished ? scenarios.slice(0, 1) : scenarios).map(
      (scenario) => ({
        scenarioId: scenario.id,
        title: scenario.title,
        verdict,
        turns: scenario.turns.map((turn, index) => ({
          index,
          prompt: turn.prompt,
          verdict,
          attempts: [attemptOf(tokPerS, ttftMs)],
        })),
      })
    ),
  };
};

const reverbOf = (overrides: Partial<ReverbResult> = {}): ReverbResult => ({
  status: 'ok',
  chatModel: 'Model A',
  quality: 'high',
  speed: 1,
  memoryMetric: null,
  texts: [],
  aggregate: {
    synthesisMs: 1,
    audioSeconds: 1,
    realTimeFactor: REFERENCE_RTF,
    medianRealTimeFactor: REFERENCE_RTF,
    medianTimeToFirstAudioMs: 100,
  },
  ...overrides,
});

const reverbWithRtf = (rtf: number): ReverbResult => {
  const base = reverbOf();
  return {
    ...base,
    aggregate: { ...base.aggregate!, medianRealTimeFactor: rtf },
  };
};

const runOf = (models: ModelResult[], reverb?: ReverbResult): BenchmarkRun => ({
  startedAt: '2026-12-01T10:00:00.000Z',
  appVersion: '1.4.3',
  build: '1',
  mode: 'full',
  device: {
    id: 'd',
    name: 'Pixel 8',
    platform: 'android',
    osVersion: '16',
    ramGB: 8,
  },
  models,
  ...(reverb && { reverb }),
});

describe('gateScore', () => {
  it('carries the score version', () => {
    expect(gateScore(runOf([modelOf()])).scoreVersion).toBe(SCORE_VERSION);
    expect(SCORE_VERSION).toBe(1);
  });

  it('scores the reference device at 50 for performance', () => {
    const score = gateScore(runOf([modelOf()], reverbOf()));

    expect(score.performance).toBe(50);
    expect(score.parts.decodeScore).toBe(50);
    expect(score.parts.ttftScore).toBe(50);
    expect(score.parts.reverbScore).toBe(50);
    expect(score.total).toBe(Math.round(0.5 * 100 + 0.3 * 50 + 0.2 * 100));
  });

  it('adds 25 points per doubling of decode speed and clamps at 0 and 100', () => {
    const decode = (tokPerS: number) =>
      gateScore(runOf([modelOf({ tokPerS })])).parts.decodeScore;

    expect(decode(40)).toBe(75);
    expect(decode(10)).toBe(25);
    expect(decode(1)).toBe(0);
    expect(decode(1000)).toBe(100);
  });

  it('rewards a lower time to first token', () => {
    const ttft = (ttftMs: number) =>
      gateScore(runOf([modelOf({ ttftMs })])).parts.ttftScore;

    expect(ttft(750)).toBe(75);
    expect(ttft(3000)).toBe(25);
    expect(ttft(1)).toBe(100);
    expect(ttft(1e7)).toBe(0);
  });

  it('rewards a lower Reverb real-time factor', () => {
    const reverb = (rtf: number) =>
      gateScore(runOf([modelOf()], reverbWithRtf(rtf))).parts.reverbScore;

    expect(reverb(0.25)).toBe(75);
    expect(reverb(1)).toBe(25);
    expect(reverb(0.0001)).toBe(100);
    expect(reverb(100)).toBe(0);
  });

  it('takes the median across loaded models', () => {
    const score = gateScore(
      runOf([
        modelOf({ name: 'A', tokPerS: 10 }),
        modelOf({ name: 'B', tokPerS: 20 }),
        modelOf({ name: 'C', tokPerS: 80 }),
      ])
    );

    expect(score.parts.decodeTokPerS).toBe(20);
  });

  it('averages only the components that exist when Reverb is missing', () => {
    const score = gateScore(runOf([modelOf({ tokPerS: 40, ttftMs: 1500 })]));

    expect(score.parts.reverbScore).toBeNull();
    expect(score.performance).toBe(63);
  });

  it('ignores a skipped Reverb phase without penalty', () => {
    const skipped = gateScore(
      runOf([modelOf()], reverbOf({ status: 'skipped', aggregate: undefined }))
    );
    const absent = gateScore(runOf([modelOf()]));

    expect(skipped).toEqual(absent);
    expect(skipped.stability).toBe(100);
  });

  it('multiplies stability by 0.8 when Reverb errors', () => {
    const score = gateScore(
      runOf([modelOf()], reverbOf({ status: 'error', error: 'killed' }))
    );

    expect(score.stability).toBe(80);
    expect(score.parts.reverbFailed).toBe(true);
    expect(score.parts.reverbScore).toBeNull();
  });

  it('counts a model that never finished as unstable once the run is over', () => {
    const score = gateScore({
      ...runOf([
        modelOf({ name: 'A' }),
        modelOf({ name: 'B', unfinished: true }),
      ]),
      finishedAt: '2026-12-01T11:00:00.000Z',
    });

    expect(score.stability).toBe(50);
    expect(score.parts.modelsHealthy).toBe(1);
    expect(score.parts.modelsAttempted).toBe(2);
  });

  it('leaves the model still being tested out of stability while the run goes on', () => {
    const running = gateScore(
      runOf([modelOf({ name: 'A' }), modelOf({ name: 'B', unfinished: true })])
    );
    const firstModel = gateScore(
      runOf([modelOf({ name: 'A', unfinished: true })])
    );

    expect(running.stability).toBe(100);
    expect(firstModel.stability).toBe(100);
  });

  it('keeps the failing turns of the model being tested in quality and leaves it out of stability only', () => {
    const complete = gateScore(runOf([modelOf({ name: 'A' })]));
    const withPartial = gateScore(
      runOf([
        modelOf({ name: 'A' }),
        modelOf({ name: 'B', unfinished: true, verdict: 'fail' }),
      ])
    );

    expect(withPartial.parts.turnsJudged).toBeGreaterThan(
      complete.parts.turnsJudged
    );
    expect(withPartial.quality).toBeLessThan(complete.quality);
    expect(withPartial.stability).toBe(100);
  });

  it('counts a model that did not load as unstable and leaves it out of speed', () => {
    const score = gateScore(
      runOf([
        modelOf({ name: 'A', tokPerS: 40 }),
        modelOf({ name: 'B', loadError: 'out of memory' }),
      ])
    );

    expect(score.stability).toBe(50);
    expect(score.parts.decodeTokPerS).toBe(40);
  });

  it('does not count skipped models as attempted', () => {
    const score = gateScore(
      runOf([modelOf(), modelOf({ name: 'B', skippedReason: 'too big' })])
    );

    expect(score.stability).toBe(100);
    expect(score.parts.modelsAttempted).toBe(1);
  });

  it('measures quality as the share of turns that pass after the retry', () => {
    const passing = modelOf({ name: 'A' });
    const failing = modelOf({ name: 'B', verdict: 'fail' });
    const warning = modelOf({ name: 'C', verdict: 'warn' });

    expect(gateScore(runOf([passing, failing])).quality).toBe(50);
    expect(gateScore(runOf([passing, warning])).quality).toBe(100);
  });

  it('takes quality from the judged turns when they are given', () => {
    const run = runOf([modelOf()]);
    const judged: JudgedTurn[] = [
      { model: 'Model A', scenario: 'base-chat', index: 0, passed: true },
      { model: 'Model A', scenario: 'base-chat', index: 1, passed: false },
      { model: 'Model A', scenario: 'base-chat', index: 2, passed: true },
      { model: 'Model A', scenario: 'base-chat', index: 3, passed: true },
    ];

    expect(gateScore(run, judged).quality).toBe(75);
    expect(gateScore(run, judged).parts.turnsJudged).toBe(4);
    expect(judgedTurnKey('Model A', 'base-chat', 1)).toBe(
      'Model A|base-chat|1'
    );
  });

  it('scores an old report without Reverb', () => {
    const score = gateScore(runOf([modelOf({ tokPerS: 30 })]));

    expect(score.total).toBeGreaterThan(0);
    expect(score.total).toBeLessThanOrEqual(100);
    expect(Number.isInteger(score.total)).toBe(true);
  });

  it('gives a run with no models a score of zero', () => {
    const score = gateScore(runOf([]));

    expect(score.total).toBe(0);
  });

  it('computes the documented sample', () => {
    const score = gateScore(
      runOf(
        [modelOf({ tokPerS: 40, ttftMs: 750 })],
        reverbWithRtf(REFERENCE_RTF / 2)
      )
    );

    expect(score).toMatchObject({
      total: 93,
      quality: 100,
      performance: 75,
      stability: 100,
    });
  });

  it('labels a simulator score', () => {
    const score = gateScore(runOf([modelOf()]));

    expect(gateScoreLabel(score, false)).toBe(`${score.total}`);
    expect(gateScoreLabel(score, true)).toBe(
      `${score.total} · ${SIMULATOR_SCORE_LABEL}`
    );
  });
});
