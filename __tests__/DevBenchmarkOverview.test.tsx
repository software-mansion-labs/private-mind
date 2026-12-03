import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { OverviewScreen } from '../components/devBenchmark/OverviewScreen';
import { ProblemsScreen } from '../components/devBenchmark/ProblemsScreen';
import { ModelsScreen } from '../components/devBenchmark/ModelsScreen';
import { useDevBenchmarkStore } from '../store/devBenchmarkStore';
import {
  applyRunToRecords,
  emptyRecordBook,
} from '../utils/devBenchmark/records';
import {
  CONTEXT_SCENARIO_IDS,
  TEMPERATURE_SCENARIO_IDS,
} from '../utils/devBenchmark/variants';
import { versionPoints } from '../utils/devBenchmark/trend';
import {
  STANDARD_SUITES,
  standardTurnsPerModel,
} from '../utils/devBenchmark/standard/suites';
import type {
  ModelResult,
  ScenarioResult,
  TurnResult,
  Verdict,
} from '../utils/devBenchmark/types';
import {
  attemptOf,
  modelOf,
  runOf,
  wideModelOf,
} from './helpers/benchmarkRuns';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => ({}) }));

jest.mock('../context/VectorStoreContext', () => ({
  useVectorStore: () => ({ vectorStore: null, embeddings: null }),
}));

jest.mock('../components/drawer/DrawerToggleButton', () => ({
  __esModule: true,
  default: () => null,
}));

const mockResume = jest.fn();

jest.mock('../components/devBenchmark/useBenchmarkControls', () => ({
  useBenchmarkControls: () => ({
    isBusy: ['running', 'stopping'].includes(
      require('../store/devBenchmarkStore').useDevBenchmarkStore.getState()
        .status
    ),
    ready: false,
    resumable:
      require('../store/devBenchmarkStore').useDevBenchmarkStore.getState()
        .resumable,
    startRun: jest.fn(),
    resumeRun: mockResume,
  }),
}));

jest.mock('../utils/devBenchmark/runner', () => ({
  refreshResumableReport: jest.fn(),
  stopDevBenchmark: jest.fn(),
  discardPausedRun: jest.fn(),
  runDevBenchmark: jest.fn(),
}));

jest.mock('../store/embeddingModelStore', () => ({
  useEmbeddingModelStore: { getState: () => ({ ensureReady: jest.fn() }) },
}));

jest.mock('../store/llmStore', () => ({
  useLLMStore: { getState: () => ({}) },
}));

jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: { isEmulatorSync: () => false },
}));

const cleanRun = () => runOf({}, [modelOf('Model A'), modelOf('Model B')]);
const brokenRun = () =>
  runOf({}, [modelOf('Model A'), modelOf('Model B', ['web-topic-switch'])]);

const show = (run: ReturnType<typeof runOf> | null, extra = {}) =>
  useDevBenchmarkStore.setState({
    status: 'idle',
    run,
    history: [],
    regressions: [],
    records: emptyRecordBook(),
    recordBreaks: null,
    ...extra,
  });

const manyModels = (count: number) =>
  Array.from({ length: count }, (_, index) => modelOf(`Model ${index}`));

describe('dev benchmark overview', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it('offers one short line and Start before the first run', () => {
    show(null);
    render(<OverviewScreen />);

    expect(screen.getByText('No benchmark run yet.')).toBeTruthy();
    fireEvent.press(screen.getByTestId('dev-benchmark-start'));

    expect(mockPush).toHaveBeenCalledWith('/dev-benchmark/setup');
    expect(screen.queryByTestId('dev-benchmark-problems')).toBeNull();
  });

  it('shows no Problems card when nothing failed', () => {
    show(cleanRun());
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-score-total')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-categories')).toBeTruthy();
    expect(screen.queryByTestId('dev-benchmark-problems')).toBeNull();
  });

  it('shows only the problem counts and opens the problems screen', () => {
    show(brokenRun());
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-problems-text')).toHaveTextContent(
      /^\d+ errors?( · \d+ warnings?)?$|^\d+ warnings?$/
    );
    expect(screen.queryByText(/web-topic-switch/)).toBeNull();
    fireEvent.press(screen.getByTestId('dev-benchmark-problems'));

    expect(mockPush).toHaveBeenCalledWith('/dev-benchmark/problems');
  });

  it('shows the score as a percentage of the record and flags a new record', () => {
    const run = brokenRun();
    const first = applyRunToRecords(emptyRecordBook(), run);
    show({ ...run, records: first.records! }, { records: first.book });
    render(<OverviewScreen />);

    expect(screen.getAllByText(/100% of record/).length).toBeGreaterThan(0);
    expect(screen.getByText('Reference set')).toBeTruthy();
  });

  it('shows the change against the previous run beside the score and on the tiles', () => {
    const previous = runOf(
      { startedAt: '2026-11-01T10:00:00.000Z', appVersion: '1.4.2' },
      [
        modelOf('Model A', ['web-topic-switch']),
        modelOf('Model B', ['web-topic-switch']),
      ]
    );
    show(cleanRun(), { history: [previous] });
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-score')).toHaveProp(
      'accessibilityLabel',
      expect.stringMatching(/\+\d+ against the previous run/)
    );
    expect(screen.getByTestId('dev-benchmark-category-web')).toHaveTextContent(
      /\+\d+/
    );
    expect(screen.getByTestId('dev-benchmark-versions')).toHaveTextContent(
      'this run 1.4.3 (5) · Full'
    );
  });

  it('opens a category with its bar', () => {
    show(brokenRun());
    render(<OverviewScreen />);

    fireEvent.press(screen.getByTestId('dev-benchmark-category-web'));

    expect(mockPush).toHaveBeenCalledWith('/dev-benchmark/category?id=web');
  });

  it('shows a compact progress bar with tests and time left while running', () => {
    show(
      { ...cleanRun(), status: 'running', finishedAt: undefined },
      { status: 'running', queue: [{ modelId: 1 }] }
    );
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-timing').props.children).toMatch(
      /^\d+ of \d+ tests · /
    );
    expect(screen.getByTestId('dev-benchmark-stop')).toBeTruthy();
    expect(screen.queryByTestId('dev-benchmark-open-setup')).toBeNull();
  });

  it('lists every problem on the problems screen and says so when there are none', () => {
    show(brokenRun());
    const { unmount } = render(<ProblemsScreen />);
    expect(screen.getByText(/Failed answers/)).toBeTruthy();
    unmount();

    show(cleanRun());
    render(<ProblemsScreen />);
    expect(screen.getByText('Nothing red or yellow.')).toBeTruthy();
  });

  it('lists models best first with their speed', () => {
    show(
      runOf({}, [modelOf('Slow', ['base-chat'], 5), modelOf('Fast', [], 30)])
    );
    render(<ModelsScreen />);

    const rows = screen.getAllByTestId(/dev-benchmark-model-/);
    expect(rows[0]).toHaveTextContent(/^Fast/);
    expect(rows[1]).toHaveTextContent(/^Slow/);
    expect(screen.getByText(/30\.0 tok\/s · TTFT 400 ms/)).toBeTruthy();
  });

  it('says Paused with one tap to resume after the run was stopped', () => {
    const paused = {
      ...brokenRun(),
      status: 'stopped' as const,
      finishedAt: undefined,
    };
    show(paused, {
      resumable: { path: '/reports/r.json', run: paused },
      queue: [{ modelId: 1 }, { modelId: 2 }, { modelId: 3 }],
    });
    mockResume.mockClear();
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-status')).toHaveTextContent(
      'Paused'
    );
    expect(
      screen.getByText(/Paused at \d+ of ~\d+ tests · \d+ of \d+ models/)
    ).toBeTruthy();
    fireEvent.press(screen.getByTestId('dev-benchmark-resume'));

    expect(mockResume).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('dev-benchmark-discard')).toBeTruthy();
  });

  it('offers no Resume for a finished run', () => {
    show(cleanRun());
    render(<OverviewScreen />);

    expect(screen.queryByTestId('dev-benchmark-resume')).toBeNull();
    expect(screen.getByTestId('dev-benchmark-status')).toHaveTextContent(
      'Finished'
    );
  });

  it('names the app version and build on the leaderboard', () => {
    show(cleanRun());
    render(<ModelsScreen />);

    expect(
      screen.getByTestId('dev-benchmark-version-caption')
    ).toHaveTextContent(/^1\.4\.3 \(5\)/);
  });

  it('shows where the record came from', () => {
    const run = brokenRun();
    const first = applyRunToRecords(emptyRecordBook(), run);
    show({ ...run, records: first.records! }, { records: first.book });
    render(<OverviewScreen />);

    expect(screen.getByText(/record \d+ in 1\.4\.3 \(5\)/)).toBeTruthy();
  });

  it('counts models and tests of a paused run restored from disk against the planned models', () => {
    const paused = {
      ...runOf({}, [modelOf('A'), modelOf('B'), modelOf('C'), modelOf('D')]),
      status: 'stopped' as const,
      finishedAt: undefined,
      plannedModels: 15,
    };
    show(paused, { resumable: { path: '/r.json', run: paused }, queue: [] });
    render(<OverviewScreen />);

    expect(
      screen.getByText('Paused at 88 of ~330 tests · 4 of 15 models')
    ).toBeTruthy();
  });

  it('shows no change for a run that is not finished and says to compare later', () => {
    const paused = {
      ...cleanRun(),
      status: 'stopped' as const,
      finishedAt: undefined,
    };
    const previous = runOf({
      startedAt: '2026-11-01T10:00:00.000Z',
      appVersion: '1.4.2',
    });
    show(paused, {
      history: [previous],
      resumable: { path: '/r.json', run: paused },
    });
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-compare-pending')).toBeTruthy();
    expect(screen.queryByText(/ vs /)).toBeNull();
  });

  it('names the mode of the run and marks a simulator run', () => {
    show(runOf({ mode: 'wide', simulator: true }, [modelOf('Model A')]));
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-versions')).toHaveTextContent(
      'this run 1.4.3 (5) · Wide · simulator'
    );
  });

  it('shows only the header, the category tiles, the model map and the action bar', () => {
    show(
      runOf({}, [
        modelOf('Alpha', [], 30),
        modelOf('Bravo', ['base-chat'], 25),
        modelOf('Charlie', [], 20),
        modelOf('Delta', ['document-qa'], 15),
        modelOf('Echo', [], 10),
      ])
    );
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-score-total')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-categories')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-model-map')).toHaveTextContent(
      /^Models/
    );
    expect(screen.queryByText('Top models')).toBeNull();
    expect(screen.getByTestId('dev-benchmark-action-bar')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-open-setup')).toBeTruthy();
    expect(screen.queryByText(/turns/)).toBeNull();
    expect(screen.queryByTestId('dev-benchmark-run-state')).toBeNull();
  });

  it('opens all models from the map once it is cut at the row limit', () => {
    show(runOf({}, manyModels(9)));
    render(<OverviewScreen />);

    expect(screen.getByText('All models (9) ›')).toBeTruthy();
    fireEvent.press(screen.getByTestId('dev-benchmark-open-models'));

    expect(mockPush).toHaveBeenCalledWith('/dev-benchmark/models');
  });

  it('lays the category tiles out two to a row', () => {
    show(cleanRun());
    render(<OverviewScreen />);

    const tiles = screen.getByTestId('dev-benchmark-categories');
    expect(tiles.children).toHaveLength(
      Math.ceil(screen.getAllByTestId(/^dev-benchmark-category-/).length / 2)
    );
  });

  it('puts the progress and Pause in the action bar while running and no new run', () => {
    show(
      { ...cleanRun(), status: 'running', finishedAt: undefined },
      { status: 'running', queue: [{ modelId: 1 }] }
    );
    render(<OverviewScreen />);

    const bar = screen.getByTestId('dev-benchmark-action-bar');
    expect(bar).toContainElement(screen.getByTestId('dev-benchmark-stop'));
    expect(bar).toContainElement(screen.getByTestId('dev-benchmark-timing'));
    expect(screen.queryByTestId('dev-benchmark-open-setup')).toBeNull();
  });

  it('puts Resume and Discard in the action bar when paused', () => {
    const paused = {
      ...brokenRun(),
      status: 'stopped' as const,
      finishedAt: undefined,
    };
    show(paused, { resumable: { path: '/r.json', run: paused } });
    render(<OverviewScreen />);

    const bar = screen.getByTestId('dev-benchmark-action-bar');
    expect(bar).toContainElement(screen.getByTestId('dev-benchmark-resume'));
    expect(bar).toContainElement(screen.getByTestId('dev-benchmark-discard'));
    expect(screen.queryByTestId('dev-benchmark-open-setup')).toBeNull();
  });

  it('shows the Context window and Robustness tiles of a wide run', () => {
    show(
      runOf({ mode: 'wide' }, [
        wideModelOf('Model A', [
          { id: 'ctx:low', scenarios: CONTEXT_SCENARIO_IDS },
          { id: 'temp:low', scenarios: TEMPERATURE_SCENARIO_IDS },
        ]),
      ])
    );
    render(<OverviewScreen />);

    expect(
      screen.getByTestId('dev-benchmark-category-contextWindow')
    ).toHaveTextContent(/^Context window/);
    fireEvent.press(screen.getByTestId('dev-benchmark-category-robustness'));
    expect(mockPush).toHaveBeenCalledWith(
      '/dev-benchmark/category?id=robustness'
    );
  });
});

const suiteResultOf = (
  suite: (typeof STANDARD_SUITES)[number],
  passRate: number
): ScenarioResult => {
  const total = suite.scenario.turns.length;
  const passing = Math.round(total * passRate);
  const turns: TurnResult[] = suite.scenario.turns.map((turn, index) => {
    const verdict: Verdict = index < passing ? 'pass' : 'fail';
    return {
      index,
      prompt: turn.prompt,
      verdict,
      attempts: [attemptOf(verdict)],
    };
  });
  return {
    scenarioId: suite.scenarioId,
    title: suite.title,
    verdict: 'pass',
    turns,
  };
};

const withStandardOf = (model: ModelResult, passRate: number): ModelResult => ({
  ...model,
  standardTurnsPlanned: standardTurnsPerModel(),
  standardScenarios: STANDARD_SUITES.map((suite) =>
    suiteResultOf(suite, passRate)
  ),
});

const standardModelOf = (name: string, passRate: number): ModelResult => ({
  ...withStandardOf(modelOf(name), passRate),
  scenarios: [],
  baseSkipped: true,
});

const standardRunOf = (passRate: number, overrides = {}) =>
  runOf({ mode: 'standard', ...overrides }, [
    standardModelOf('Model A', passRate),
    standardModelOf('Model B', passRate),
  ]);

describe('dev benchmark overview: standard score', () => {
  it('shows the Standard score and the suite breakdown, never a PM Gate Score', () => {
    show(standardRunOf(0.5));
    render(<OverviewScreen />);

    expect(screen.getByText('STANDARD SCORE')).toBeTruthy();
    expect(screen.queryByText('PM GATE SCORE')).toBeNull();
    expect(screen.queryByText(/PM Gate Score/)).toBeNull();
    expect(screen.queryByText(/of record/)).toBeNull();
    expect(screen.queryByText(/No reference yet/)).toBeNull();
    expect(screen.queryByTestId('dev-benchmark-extra-score')).toBeNull();

    fireEvent.press(screen.getByTestId('dev-benchmark-score'));

    expect(screen.getByTestId('dev-benchmark-subscore-gsm8k')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-subscore-needle')).toBeTruthy();
    expect(screen.getAllByText(/^guessing \d+%$/).length).toBe(
      STANDARD_SUITES.length
    );
    expect(screen.queryByTestId('dev-benchmark-subscore-quality')).toBeNull();
  });

  it('shows the standard categories without record markers', () => {
    show(standardRunOf(0.5));
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-category-math')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-category-knowledge')).toBeTruthy();
    expect(
      screen.getByTestId('dev-benchmark-category-multilingualMath')
    ).toBeTruthy();
    expect(screen.queryByTestId('dev-benchmark-category-chat')).toBeNull();
    expect(screen.queryByTestId('dev-benchmark-legend')).toBeNull();
  });

  it('keeps the PM Gate Score hero of a wide run and adds a Standard score line', () => {
    const base = runOf({ mode: 'wide' }, [
      withStandardOf(modelOf('Model A'), 0.5),
    ]);
    show(base);
    render(<OverviewScreen />);

    expect(screen.getByText('PM GATE SCORE')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-extra-score')).toHaveTextContent(
      /^Standard score \d+%$/
    );
  });

  it('puts no Standard score line on a full run', () => {
    show(cleanRun());
    render(<OverviewScreen />);

    expect(screen.queryByTestId('dev-benchmark-extra-score')).toBeNull();
  });

  it('compares the Standard scores of standard runs and wide runs, never the PM Gate Score', () => {
    const older = standardRunOf(0.25, {
      startedAt: '2026-11-01T10:00:00.000Z',
      appVersion: '1.4.2',
    });
    const wide = runOf(
      {
        mode: 'wide',
        startedAt: '2026-11-15T10:00:00.000Z',
        appVersion: '1.4.3',
        build: '4',
      },
      [withStandardOf(modelOf('Model A'), 0.75)]
    );
    const full = runOf({ startedAt: '2026-11-20T10:00:00.000Z' });
    const current = standardRunOf(0.5);

    const points = versionPoints(current, [older, wide, full]);

    expect(points.map((point) => point.label)).toEqual([
      expect.stringContaining('1.4.2'),
      expect.stringContaining('1.4.3 (4)'),
      expect.stringContaining('1.4.3 (5)'),
    ]);
    expect(points[0]!.score).toBeLessThan(points[2]!.score);
    expect(points[2]!.score).toBeLessThan(points[1]!.score);

    expect(Object.keys(points[0]!.categories)).not.toContain('chat');
  });

  it('keeps wide runs apart from full runs in the PM Gate trend', () => {
    const wide = runOf({ mode: 'wide' }, [
      withStandardOf(modelOf('Model A'), 0.5),
    ]);
    const older = standardRunOf(0.5, { startedAt: '2026-11-01T10:00:00.000Z' });

    expect(versionPoints(wide, [older, cleanRun()])).toHaveLength(1);
  });
});
