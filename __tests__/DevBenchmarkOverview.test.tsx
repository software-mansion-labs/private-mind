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
import { modelOf, runOf } from './helpers/benchmarkRuns';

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

  it('shows at most three problems and a link to all of them', () => {
    show(brokenRun());
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-problems')).toBeTruthy();
    expect(screen.getByText(/See all \(\d+\)/)).toBeTruthy();
    fireEvent.press(screen.getByTestId('dev-benchmark-problems-all'));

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

  it('shows the change against the previous run', () => {
    const previous = runOf(
      { startedAt: '2026-11-01T10:00:00.000Z', appVersion: '1.4.2' },
      [
        modelOf('Model A', ['web-topic-switch']),
        modelOf('Model B', ['web-topic-switch']),
      ]
    );
    show(cleanRun(), { history: [previous] });
    render(<OverviewScreen />);

    expect(screen.getByText(/vs 1\.4\.2 \(5\)/)).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-versions')).toHaveTextContent(
      'this run: 1.4.3 (5) · previous: 1.4.2 (5)'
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

    expect(screen.getByText(/record set in 1\.4\.3 \(5\)/)).toBeTruthy();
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

  it('names the date of the previous run when it has the same version', () => {
    const previous = runOf({ startedAt: '2026-11-01T10:00:00.000Z' });
    show(cleanRun(), { history: [previous] });
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-versions')).toHaveTextContent(
      /^this run: 1\.4\.3 \(5\) · previous run: 1 Nov$/
    );
    expect(screen.getByText(/vs 1 Nov/)).toBeTruthy();
  });
});
