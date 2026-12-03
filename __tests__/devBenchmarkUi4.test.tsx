import React from 'react';
import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import { OverviewScreen } from '../components/devBenchmark/OverviewScreen';
import { HeatmapScreen } from '../components/devBenchmark/HeatmapScreen';
import { DetailsScreen } from '../components/devBenchmark/DetailsScreen';
import { TrendScreen } from '../components/devBenchmark/TrendScreen';
import { useDevBenchmarkStore } from '../store/devBenchmarkStore';
import { heatmapOf } from '../utils/devBenchmark/heatmap';
import {
  problemCounts,
  problemCountsText,
  type ProblemItem,
} from '../utils/devBenchmark/problems';
import {
  applyRunToRecords,
  emptyRecordBook,
} from '../utils/devBenchmark/records';
import { compareVersions, versionPoints } from '../utils/devBenchmark/trend';
import { modelOf, runOf } from './helpers/benchmarkRuns';

const mockPush = jest.fn();
const HIDDEN = { includeHiddenElements: true };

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

jest.mock('../components/devBenchmark/useBenchmarkControls', () => ({
  useBenchmarkControls: () => ({
    isBusy: false,
    ready: false,
    resumable: null,
    startRun: jest.fn(),
    resumeRun: jest.fn(),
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

const versioned = (
  appVersion: string,
  build: string,
  day: number,
  failing: string[] = []
) =>
  runOf(
    {
      appVersion,
      build,
      startedAt: `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`,
      finishedAt: `2026-11-${String(day).padStart(2, '0')}T11:00:00.000Z`,
    },
    [modelOf('Model A', failing), modelOf('Model B', failing)]
  );

const item = (
  severity: 'fail' | 'warn',
  group: ProblemItem['group']
): ProblemItem => ({
  key: `${severity}-${group}-${Math.random()}`,
  severity,
  group,
  heading: group,
  short: group,
  text: group,
  categories: [],
});

describe('overview score', () => {
  beforeEach(() => mockPush.mockClear());

  it('hides quality, speed and stability until the score is tapped, and hides them again', () => {
    show(cleanRun());
    render(<OverviewScreen />);

    const score = screen.getByTestId('dev-benchmark-score');
    expect(score).toHaveProp('accessibilityRole', 'button');
    expect(score).toHaveProp('accessibilityState', { expanded: false });
    expect(screen.queryByTestId('dev-benchmark-subscores')).toBeNull();

    fireEvent.press(score);
    expect(screen.getByTestId('dev-benchmark-subscores')).toBeTruthy();
    expect(
      screen.getByTestId('dev-benchmark-subscore-quality')
    ).toHaveTextContent(/Quality/);
    expect(screen.getByTestId('dev-benchmark-subscore-speed')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-subscore-stability')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-score')).toHaveProp(
      'accessibilityState',
      { expanded: true }
    );

    fireEvent.press(screen.getByTestId('dev-benchmark-score'));
    expect(screen.queryByTestId('dev-benchmark-subscores')).toBeNull();
  });

  it('names the record and the version it was set in under the score', () => {
    const run = brokenRun();
    const first = applyRunToRecords(emptyRecordBook(), run);
    show({ ...run, records: first.records! }, { records: first.book });
    render(<OverviewScreen />);

    expect(screen.getByTestId('dev-benchmark-score')).toHaveProp(
      'accessibilityLabel',
      expect.stringMatching(/100% of record\. record \d+ in 1\.4\.3 \(5\)/)
    );
  });
});

describe('category tiles', () => {
  beforeEach(() => mockPush.mockClear());

  it('puts the record marker and the previous run on the bar of each tile', () => {
    const previous = versioned('1.4.2', '4', 1, ['web-topic-switch']);
    const run = cleanRun();
    const first = applyRunToRecords(emptyRecordBook(), run);
    show(
      { ...run, records: first.records! },
      {
        history: [previous],
        records: first.book,
      }
    );
    render(<OverviewScreen />);

    const tile = within(screen.getByTestId('dev-benchmark-category-web'));
    expect(tile.getByTestId('dev-benchmark-bar-record', HIDDEN)).toHaveStyle({
      left: '100%',
    });
    expect(tile.getByTestId('dev-benchmark-bar-ghost', HIDDEN)).toHaveStyle({
      width: '57%',
    });
    expect(screen.getByTestId('dev-benchmark-legend')).toBeTruthy();
  });

  it('draws no marker or ghost without a record or a previous run', () => {
    show(cleanRun());
    render(<OverviewScreen />);

    expect(screen.queryByTestId('dev-benchmark-bar-record', HIDDEN)).toBeNull();
    expect(screen.queryByTestId('dev-benchmark-bar-ghost', HIDDEN)).toBeNull();
  });
});

describe('problem counts', () => {
  it('counts fails and regressions as errors and the rest as warnings', () => {
    const counts = problemCounts([
      item('fail', 'turns'),
      item('fail', 'models'),
      item('warn', 'regressions'),
      item('warn', 'models'),
      item('warn', 'turns'),
    ]);

    expect(counts).toEqual({ errors: 3, warnings: 2 });
    expect(problemCountsText(counts)).toBe('3 errors · 2 warnings');
    expect(problemCountsText({ errors: 1, warnings: 0 })).toBe('1 error');
    expect(problemCountsText({ errors: 0, warnings: 1 })).toBe('1 warning');
  });

  it('is hidden when there are no problems and opens the problems screen otherwise', () => {
    mockPush.mockClear();
    show(cleanRun());
    const { unmount } = render(<OverviewScreen />);
    expect(screen.queryByTestId('dev-benchmark-problems')).toBeNull();
    unmount();

    show(brokenRun());
    render(<OverviewScreen />);
    fireEvent.press(screen.getByTestId('dev-benchmark-problems'));
    expect(mockPush).toHaveBeenCalledWith('/dev-benchmark/problems');
  });
});

describe('version trend', () => {
  it('orders versions oldest to newest and skips versions without a finished run', () => {
    const unfinished = {
      ...versioned('1.4.1', '3', 5),
      status: 'stopped' as const,
      finishedAt: undefined,
    };
    const points = versionPoints(versioned('1.4.3', '5', 20), [
      versioned('1.4.2', '4', 10),
      unfinished,
      versioned('1.4.0', '2', 1),
    ]);

    expect(points.map((point) => point.label)).toEqual([
      '1.4.0 (2)',
      '1.4.2 (4)',
      '1.4.3 (5)',
    ]);
  });

  it('keeps only the latest finished run of a version and its own device and mode', () => {
    const older = versioned('1.4.2', '4', 3, ['web-topic-switch']);
    const newer = versioned('1.4.2', '4', 9);
    const otherMode = { ...versioned('1.4.1', '3', 4), mode: 'quick' as const };
    const points = versionPoints(versioned('1.4.3', '5', 20), [
      older,
      newer,
      otherMode,
    ]);

    expect(points.map((point) => point.label)).toEqual([
      '1.4.2 (4)',
      '1.4.3 (5)',
    ]);
    expect(points[0]!.startedAt).toBe(newer.startedAt);
  });

  it('compares two versions per category', () => {
    const points = versionPoints(versioned('1.4.3', '5', 20), [
      versioned('1.4.2', '4', 10, ['web-topic-switch']),
    ]);
    const comparison = compareVersions(points[0]!, points[1]!);
    const web = comparison.changes.find((change) => change.id === 'web');

    expect(comparison.scoreDelta).toBe(points[1]!.score - points[0]!.score);
    expect(web!.delta).toBe(web!.to! - web!.from!);
    expect(web!.delta).toBeGreaterThan(0);
  });

  it('lists the changes since the previous version and lets two versions be picked', () => {
    show(versioned('1.4.3', '5', 20), {
      history: [
        versioned('1.4.2', '4', 10, ['web-topic-switch']),
        versioned('1.4.0', '2', 1),
      ],
    });
    render(<TrendScreen />);

    expect(screen.getByText('What changed since 1.4.2 (4)')).toBeTruthy();
    expect(
      screen.getByTestId('dev-benchmark-trend-chip-web')
    ).toHaveTextContent(/Web search \+\d+/);
    expect(screen.getAllByTestId(/^dev-benchmark-trend-bar-/)).toHaveLength(3);

    fireEvent.press(
      screen.getByTestId('dev-benchmark-trend-pick-from-1.4.0|2')
    );
    expect(screen.getByText('What changed since 1.4.0 (2)')).toBeTruthy();
    expect(screen.queryByTestId('dev-benchmark-trend-chip-web')).toBeNull();

    fireEvent.press(screen.getByTestId('dev-benchmark-trend-pick-to-1.4.2|4'));
    expect(screen.getByTestId('dev-benchmark-trend-compare')).toHaveTextContent(
      /Web search/
    );
  });

  it('opens from the overview', () => {
    mockPush.mockClear();
    show(cleanRun());
    render(<OverviewScreen />);

    fireEvent.press(screen.getByTestId('dev-benchmark-open-trend'));

    expect(mockPush).toHaveBeenCalledWith('/dev-benchmark/trend');
  });
});

describe('model map', () => {
  it('has a row per model and a column per category, with a dash where nothing loaded', () => {
    const failed = {
      ...modelOf('Broken'),
      loadError: 'out of memory',
      scenarios: [],
    };
    const grid = heatmapOf(runOf({}, [modelOf('Model A'), failed]));

    expect(grid.rows.map((row) => row.modelName).sort()).toEqual([
      'Broken',
      'Model A',
    ]);
    const broken = grid.rows.find((row) => row.modelName === 'Broken')!;
    expect(broken.loaded).toBe(false);
    expect(broken.cells.every((cell) => cell.percent === null)).toBe(true);
    expect(
      grid.rows.find((row) => row.modelName === 'Model A')!.cells
    ).toHaveLength(grid.columns.length);
  });

  it('shows the failed answers of a tapped model and category', () => {
    show(brokenRun());
    render(<HeatmapScreen />);

    fireEvent.press(
      screen.getByTestId('dev-benchmark-heatmap-cell-Model B-web')
    );

    expect(
      screen.getByTestId('dev-benchmark-heatmap-detail')
    ).toHaveTextContent(/Model B · Web search/);
    expect(screen.queryByText('No failed answers here.')).toBeNull();

    fireEvent.press(
      screen.getByTestId('dev-benchmark-heatmap-cell-Model A-web')
    );
    expect(screen.getByText('No failed answers here.')).toBeTruthy();
  });

  it('is reachable from the run details', () => {
    mockPush.mockClear();
    show(cleanRun());
    render(<DetailsScreen />);

    fireEvent.press(screen.getByTestId('dev-benchmark-open-heatmap'));

    expect(mockPush).toHaveBeenCalledWith('/dev-benchmark/heatmap');
  });
});
