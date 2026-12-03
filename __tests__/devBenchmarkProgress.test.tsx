import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { RunProgress } from '../components/devBenchmark/RunProgress';
import { pausedAtText } from '../utils/devBenchmark/runPhase';
import {
  formatDuration,
  modelsFailuresFirst,
  modelSummary,
  runProgress,
} from '../utils/devBenchmark/progress';
import { DEV_BENCHMARK_SCENARIOS } from '../utils/devBenchmark/scenarios';
import type {
  BenchmarkRun,
  ModelResult,
  TurnResult,
  Verdict,
} from '../utils/devBenchmark/types';

const STARTED_AT = '2026-12-03T10:00:00.000Z';
const TURN_MS = 6000;
const TURNS_DONE = 4;

const turn = (index: number, verdict: Verdict): TurnResult => ({
  index,
  prompt: 'q',
  verdict,
  attempts: [
    {
      raw: 'a',
      tidied: 'a',
      final: 'a',
      retries: [],
      generationError: null,
      timings: { ttftMs: 400, tokPerS: 20, turnMs: TURN_MS },
      systemChars: 1,
      promptMessages: 1,
      findings: [],
    },
  ],
});

const firstScenario = DEV_BENCHMARK_SCENARIOS[0]!;

const model = (
  id: number,
  verdict: Verdict,
  overrides: Partial<ModelResult> = {}
): ModelResult => ({
  modelId: id,
  modelName: `Model ${id}`,
  modelSizeGB: 1,
  verdict,
  scenarios: [
    {
      scenarioId: firstScenario.id,
      title: firstScenario.title,
      verdict,
      turns: Array.from({ length: TURNS_DONE }, (_, index) =>
        turn(index, index === 0 ? verdict : 'pass')
      ),
    },
  ],
  ...overrides,
});

const run: BenchmarkRun = {
  startedAt: STARTED_AT,
  appVersion: '1.4.3',
  build: '1',
  mode: 'full',
  device: {
    id: 'd',
    name: 'Phone',
    platform: 'ios',
    osVersion: '27',
    ramGB: 8,
  },
  models: [model(1, 'pass'), model(2, 'fail')],
};

const NOW = Date.parse(STARTED_AT) + 125000;
const queue = [{ modelId: 1 }, { modelId: 2 }, { modelId: 3 }];

describe('dev benchmark progress', () => {
  it('formats durations in the largest sensible unit', () => {
    expect(formatDuration(42000)).toBe('42 s');
    expect(formatDuration(125000)).toBe('2 min 5 s');
    expect(formatDuration(3720000)).toBe('1 h 2 min');
  });

  it('reports the model, scenario, turn, elapsed time and an ETA from finished turns', () => {
    const progress = runProgress(run, queue, NOW);

    expect(progress.modelNumber).toBe(2);
    expect(progress.modelCount).toBe(3);
    expect(progress.modelName).toBe('Model 2');
    expect(progress.scenarioTitle).toBe(firstScenario.title);
    expect(progress.turnNumber).toBe(TURNS_DONE + 1);
    expect(progress.elapsedMs).toBe(125000);
    expect(progress.turnsDone).toBe(TURNS_DONE * 2);
    expect(progress.etaMs).toBe(
      (125000 / progress.turnsDone) * (progress.turnsTotal - progress.turnsDone)
    );
  });

  it('projects the whole remaining run from wall-clock time, not turn time alone', () => {
    const MODELS = 15;
    const DONE = 27;
    const ELAPSED_MS = 637000;
    const slow = {
      ...run,
      models: [
        model(1, 'pass', {
          scenarios: [
            {
              scenarioId: firstScenario.id,
              title: firstScenario.title,
              verdict: 'pass',
              turns: Array.from({ length: DONE }, (_, index) =>
                turn(index, 'pass')
              ),
            },
          ],
        }),
      ],
    };
    const fifteen = Array.from({ length: MODELS }, (_, index) => ({
      modelId: index + 1,
    }));

    const progress = runProgress(
      slow,
      fifteen,
      Date.parse(STARTED_AT) + ELAPSED_MS
    );

    expect(progress.turnsTotal).toBe(330);
    expect(progress.turnsDone).toBe(DONE);
    const hoursLeft = progress.etaMs! / 3_600_000;
    expect(hoursLeft).toBeGreaterThan(1.8);
    expect(hoursLeft).toBeLessThan(2.2);
  });

  it('counts a restored paused run the way the running bar did, partial model included', () => {
    const partial = model(4, 'pass', {
      scenarios: [
        {
          scenarioId: firstScenario.id,
          title: firstScenario.title,
          verdict: 'pass',
          turns: Array.from({ length: 6 }, (_, index) => turn(index, 'pass')),
        },
        {
          scenarioId: DEV_BENCHMARK_SCENARIOS[1]!.id,
          title: DEV_BENCHMARK_SCENARIOS[1]!.title,
          verdict: 'pass',
          turns: Array.from({ length: 5 }, (_, index) => turn(index, 'pass')),
        },
        {
          scenarioId: DEV_BENCHMARK_SCENARIOS[2]!.id,
          title: DEV_BENCHMARK_SCENARIOS[2]!.title,
          verdict: 'pass',
          turns: Array.from({ length: 4 }, (_, index) => turn(index, 'pass')),
        },
      ],
    });
    const done = (id: number) =>
      model(id, 'pass', {
        scenarios: DEV_BENCHMARK_SCENARIOS.map((scenario) => ({
          scenarioId: scenario.id,
          title: scenario.title,
          verdict: 'pass' as const,
          turns: scenario.turns.map((_, index) => turn(index, 'pass')),
        })),
      });
    const restored: BenchmarkRun = {
      ...run,
      status: 'stopped',
      plannedModels: 15,
      models: [done(1), done(2), done(3), partial],
    };

    expect(pausedAtText(restored, [])).toBe(
      'at 81 of ~330 tests · 3 of 15 models'
    );
  });

  it('gives no ETA before enough turns have finished', () => {
    const early = { ...run, models: [model(1, 'pass', { scenarios: [] })] };

    expect(runProgress(early, queue, NOW).etaMs).toBeNull();
  });

  it('counts passed, warned and failed turns per model', () => {
    expect(modelSummary(model(2, 'fail'))).toMatchObject({
      passed: 3,
      failed: 1,
      total: 4,
      tokPerS: 20,
      ttftMs: 400,
    });
  });

  it('puts failing models before warnings and passes', () => {
    const ordered = modelsFailuresFirst([
      model(1, 'pass'),
      model(2, 'warn'),
      model(3, 'fail'),
    ]);

    expect(ordered.map((item) => item.modelId)).toEqual([3, 2, 1]);
  });
});

describe('RunProgress', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('shows progress, elapsed time and ETA', () => {
    render(
      <RunProgress
        run={run}
        queue={queue}
        activity="Model 2 · Base chat"
        stopping={false}
        onStop={jest.fn()}
      />
    );

    expect(screen.getByTestId('dev-benchmark-timing').props.children).toMatch(
      /^8 of 66 tests · ~\d+ min left$/
    );
    expect(
      screen.getByText(/Model 2 · Base chat · elapsed 2 min 5 s/)
    ).toBeTruthy();
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByText(/elapsed 2 min 6 s/)).toBeTruthy();
  });

  it('asks for confirmation before stopping', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const onStop = jest.fn();
    render(
      <RunProgress
        run={run}
        queue={queue}
        activity=""
        stopping={false}
        onStop={onStop}
      />
    );

    fireEvent.press(screen.getByTestId('dev-benchmark-stop'));

    expect(onStop).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0]![2]!;
    buttons.find((button) => button.text === 'Pause')!.onPress!();
    expect(onStop).toHaveBeenCalledTimes(1);
  });
});
