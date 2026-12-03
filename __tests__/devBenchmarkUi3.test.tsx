import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CategoryDetailScreen } from '../components/devBenchmark/CategoryDetailScreen';
import { SetupScreen } from '../components/devBenchmark/SetupScreen';
import {
  scoreColor,
  scoreVerdict,
} from '../components/devBenchmark/verdictColor';
import { useDevBenchmarkStore } from '../store/devBenchmarkStore';
import { lightTheme, type Theme } from '../styles/colors';
import {
  DEFAULT_TURN_MS,
  estimateRunMs,
  formatEstimate,
  medianTurnMs,
} from '../utils/devBenchmark/estimate';
import { emptyRecordBook } from '../utils/devBenchmark/records';
import {
  GOOD_PERCENT,
  OK_PERCENT,
  scaleBand,
} from '../utils/devBenchmark/scale';
import {
  CONTEXT_SCENARIO_IDS,
  TEMPERATURE_SCENARIO_IDS,
} from '../utils/devBenchmark/variants';
import { modelOf, runOf, wideModelOf } from './helpers/benchmarkRuns';

let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => ({}) }));

jest.mock('../context/VectorStoreContext', () => ({
  useVectorStore: () => ({ vectorStore: null, embeddings: null }),
}));

jest.mock('../components/drawer/DrawerToggleButton', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../components/benchmark/ModelSelector', () => ({
  ModelSelector: () => null,
}));

jest.mock('../utils/devBenchmark/runner', () => ({
  runDevBenchmark: jest.fn(),
}));

jest.mock('../store/embeddingModelStore', () => ({
  useEmbeddingModelStore: { getState: () => ({ ensureReady: jest.fn() }) },
}));

jest.mock('../store/llmStore', () => ({
  useLLMStore: { getState: () => ({}) },
}));

jest.mock('../store/modelStore', () => ({
  useModelStore: (select: (state: { models: unknown[] }) => unknown) =>
    select({
      models: [1, 2, 3, 4].map((id) => ({
        id,
        modelName: `Model ${id}`,
        source: 'built-in',
        isDownloaded: true,
        modelPath: '',
        tokenizerPath: '',
        tokenizerConfigPath: '',
      })),
    }),
}));

jest.mock('../utils/devBenchmark/inventory', () => ({
  benchmarkableModels: (models: unknown[]) => models,
  modelsForMode: (_mode: string, models: unknown[]) => models,
}));

jest.mock('../utils/modelCompatibility', () => ({
  getDeviceMemoryGB: () => 8,
}));

const theme: Theme = {
  ...lightTheme,
  insets: { top: 0, bottom: 0, left: 0, right: 0 },
};

describe('one colour scale for every bar', () => {
  it('keeps green from 90, amber from 75 and red below', () => {
    expect(GOOD_PERCENT).toBe(90);
    expect(OK_PERCENT).toBe(75);
    expect([100, 90, 89, 75, 74, 0].map(scaleBand)).toEqual([
      'good',
      'good',
      'ok',
      'ok',
      'poor',
      'poor',
    ]);
  });

  it('colours scores and percentages with the same thresholds', () => {
    expect(scoreVerdict(90)).toBe('pass');
    expect(scoreVerdict(80)).toBe('warn');
    expect(scoreVerdict(60)).toBe('fail');
    expect(scoreColor(theme, 95)).toBe(theme.text.success);
    expect(scoreColor(theme, 75)).toBe(theme.text.warning);
    expect(scoreColor(theme, 10)).toBe(theme.text.error);
  });
});

describe('run duration estimate', () => {
  it('takes the median turn time of this device from earlier runs', () => {
    const fast = runOf({}, [modelOf('A')]);
    const slow = runOf({ device: { ...fast.device, id: 'other' } }, [
      modelOf('B'),
    ]);

    expect(medianTurnMs([fast, slow], 'device-a')).toBe(5000);
    expect(medianTurnMs([], 'device-a')).toBeNull();
  });

  it('makes wide longer than full, and full longer than quick', () => {
    const base = { modelCount: 6, ramGB: 8, turnMs: 20_000 };
    const quick = estimateRunMs({ mode: 'quick', ...base });
    const full = estimateRunMs({ mode: 'full', ...base });
    const wide = estimateRunMs({ mode: 'wide', ...base });

    expect(quick).toBeLessThan(full);
    expect(full * 2).toBeLessThan(wide);
  });

  it('falls back to a default turn time when the device has no history', () => {
    expect(
      estimateRunMs({ mode: 'quick', modelCount: 3, ramGB: 8, turnMs: null })
    ).toBe(
      estimateRunMs({
        mode: 'quick',
        modelCount: 3,
        ramGB: 8,
        turnMs: DEFAULT_TURN_MS,
      })
    );
  });

  it('rounds to minutes under an hour and to five minutes above', () => {
    expect(formatEstimate(7 * 60_000 + 20_000)).toBe('about 7 min');
    expect(formatEstimate(90 * 60_000)).toBe('about 1 h 30 min');
    expect(formatEstimate(122 * 60_000)).toBe('about 2 h');
  });
});

describe('the new run screen', () => {
  beforeEach(() => {
    useDevBenchmarkStore.setState({
      status: 'idle',
      run: null,
      history: [],
      resumable: null,
    });
  });

  it('offers Quick, Full and Wide, each with a one-line description and an estimate', () => {
    render(<SetupScreen />);

    for (const mode of ['quick', 'release', 'full', 'wide']) {
      expect(screen.getByTestId(`dev-benchmark-mode-${mode}`)).toBeTruthy();
      expect(
        screen.getByTestId(`dev-benchmark-mode-${mode}-duration`)
      ).toHaveTextContent(/^about /);
    }
    expect(
      screen.getByText(/other context sizes and temperatures/)
    ).toBeTruthy();
  });

  it('marks the chosen mode as selected', () => {
    render(<SetupScreen />);

    fireEvent.press(screen.getByTestId('dev-benchmark-mode-wide'));

    expect(screen.getByTestId('dev-benchmark-mode-wide')).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ selected: true })
    );
    expect(screen.getByTestId('dev-benchmark-mode-full')).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ selected: false })
    );
  });
});

describe('the category detail of a wide run', () => {
  const wide = () =>
    runOf({ mode: 'wide' }, [
      wideModelOf('Model A', [
        {
          id: 'ctx:low',
          scenarios: CONTEXT_SCENARIO_IDS,
          peakMemoryBytes: 2 * 1024 ** 3,
          ttftMs: 300,
        },
        { id: 'temp:low', scenarios: TEMPERATURE_SCENARIO_IDS },
        {
          id: 'temp:high',
          scenarios: TEMPERATURE_SCENARIO_IDS,
          failing: [{ scenario: 'base-chat', index: 0 }],
        },
      ]),
    ]);

  const show = (id: string) => {
    mockParams = { id };
    useDevBenchmarkStore.setState({
      status: 'idle',
      run: wide(),
      history: [],
      regressions: [],
      records: emptyRecordBook(),
      recordBreaks: null,
    });
    render(<CategoryDetailScreen />);
  };

  it('shows the pass rate of each context size with its time and memory cost', () => {
    show('contextWindow');

    expect(screen.getByTestId('dev-benchmark-variant-ctx:auto')).toBeTruthy();
    expect(
      screen.getByTestId('dev-benchmark-variant-ctx:low')
    ).toHaveTextContent(/Low.*100%.*TTFT 300 ms · peak 2\.00 GB/);
  });

  it('shows the pass rate of each temperature and how many turns are fragile', () => {
    show('robustness');

    expect(screen.getByTestId('dev-benchmark-variant-temp:low')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-variant-temp:high')).toBeTruthy();
    expect(screen.getByTestId('dev-benchmark-fragile')).toHaveTextContent(
      /fragile|No fragile/
    );
  });
});
