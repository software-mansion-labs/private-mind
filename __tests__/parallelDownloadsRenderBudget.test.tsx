import React, { Profiler } from 'react';
import { act, render, screen } from '@testing-library/react-native';
import {
  PROGRESS_FLUSH_INTERVAL_MS,
  resetDownloadAttempts,
  useModelStore,
} from '../store/modelStore';
import * as modelRepository from '../database/modelRepository';
import {
  installFakeResourceFetcher,
  type FakeResourceFetcher,
} from './support/resourceFetcherFake';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  Pressable: require('react-native').Pressable,
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}));

jest.mock('expo-router/react-navigation', () => ({
  getDefaultHeaderHeight: () => 56,
  HeaderHeightContext: require('react').createContext(undefined),
}));

const mockRenders = {
  rows: 0,
  downloadsScreen: 0,
  headerButton: 0,
  managementSheet: 0,
};

jest.mock('expo-sqlite', () => ({
  useSQLiteContext: () => {
    mockRenders.managementSheet += 1;
    return {};
  },
}));

jest.mock('../hooks/useHoldModal', () => ({ useHoldModal: () => {} }));

jest.mock('../database/modelRepository');

jest.mock('@react-native-community/netinfo', () => ({
  fetch: jest.fn(async () => ({
    isConnected: true,
    isInternetReachable: true,
  })),
  addEventListener: jest.fn(() => () => {}),
}));

jest.mock('../utils/modelFileIntegrity', () => ({
  checkDownloadedModelFile: jest.fn(async () => 'intact'),
  forgetVerifiedModelFile: jest.fn(async () => undefined),
  noteModelLoadSettled: jest.fn(async () => undefined),
  verificationNeedOf: jest.fn(async () => 'none'),
}));

jest.mock('../utils/Feedback', () => ({
  Feedback: new Proxy({}, { get: () => jest.fn() }),
}));

jest.mock('../hooks/useModelDownload', () => {
  const actual = jest.requireActual('../hooks/useModelDownload');
  return {
    ...actual,
    useModelDownload: (...args: unknown[]) => {
      mockRenders.rows += 1;
      return actual.useModelDownload(...args);
    },
  };
});

jest.mock('../components/model-hub/SectionHeader', () => {
  const Actual = jest.requireActual(
    '../components/model-hub/SectionHeader'
  ).default;
  return {
    __esModule: true,
    default: (props: { title: string }) => {
      if (props.title.startsWith('Downloading')) {
        mockRenders.downloadsScreen += 1;
      }
      return <Actual {...props} />;
    },
  };
});

import DownloadsScreen from '../app/(modals)/model-hub/downloads';
import DownloadsHeaderButton from '../components/model-hub/DownloadsHeaderButton';

const PARALLEL_DOWNLOADS = 15;
const NATIVE_EVENT_INTERVAL_MS = 100;
const MEASURED_MS = 10_000;
const FLUSHES = MEASURED_MS / PROGRESS_FLUSH_INTERVAL_MS;

const modelAt = (index: number) => ({
  id: index + 1,
  modelName: `Model ${index + 1}`,
  source: 'remote' as const,
  isDownloaded: false,
  modelSize: 2,
  modelPath: `https://example.com/model-${index + 1}.pte`,
  tokenizerPath: `https://example.com/tokenizer-${index + 1}.json`,
  tokenizerConfigPath: `https://example.com/tokenizer_config-${index + 1}.json`,
});

const models = Array.from({ length: PARALLEL_DOWNLOADS }, (_, i) => modelAt(i));

const finalProgressOf = (index: number) =>
  0.9 * ((index + 1) / PARALLEL_DOWNLOADS);

let fetcher: FakeResourceFetcher;

const releaseFetcher = async () => {
  for (let round = 0; round < 5; round++) {
    await act(() => fetcher.releaseSizeLookups());
  }
};

const resetRenderCounts = () =>
  Object.assign(mockRenders, {
    rows: 0,
    downloadsScreen: 0,
    headerButton: 0,
    managementSheet: 0,
  });

const renderDownloadsWhileDownloading = async () => {
  const countHeaderRender = () => {
    mockRenders.headerButton += 1;
  };
  render(
    <>
      <Profiler id="header" onRender={countHeaderRender}>
        <DownloadsHeaderButton onPress={jest.fn()} />
      </Profiler>
      <DownloadsScreen />
    </>
  );
  act(() => {
    models.forEach((model) => useModelStore.getState().downloadModel(model));
  });
  await releaseFetcher();
  resetRenderCounts();
};

const reportProgressAsNativeEvents = () => {
  const ticks = MEASURED_MS / NATIVE_EVENT_INTERVAL_MS;
  for (let tick = 1; tick <= ticks; tick++) {
    models.forEach((model, index) =>
      act(() =>
        fetcher.reportProgress(
          model.modelPath,
          (tick / ticks) * finalProgressOf(index)
        )
      )
    );
    act(() => jest.advanceTimersByTime(NATIVE_EVENT_INTERVAL_MS));
  }
};

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  resetDownloadAttempts();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  (modelRepository.getAllModels as jest.Mock).mockResolvedValue(models);
  (modelRepository.updateModelDownloaded as jest.Mock).mockResolvedValue(
    undefined
  );
  fetcher = installFakeResourceFetcher();
  models.forEach((model) => fetcher.setSize(model.modelPath, 2_000_000_000));
  useModelStore.setState({
    db: {} as never,
    models,
    downloadedModels: [],
    downloadStates: {},
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe(`${PARALLEL_DOWNLOADS} parallel downloads on the Downloads screen`, () => {
  it('update the store at most once per flush interval in total', async () => {
    await renderDownloadsWhileDownloading();
    let storeUpdates = 0;
    const unsubscribe = useModelStore.subscribe(() => {
      storeUpdates += 1;
    });

    reportProgressAsNativeEvents();
    unsubscribe();

    expect(storeUpdates).toBeLessThanOrEqual(FLUSHES);
  });

  it('do not re-render the screen or its sheet for progress alone', async () => {
    await renderDownloadsWhileDownloading();

    reportProgressAsNativeEvents();

    expect(mockRenders.downloadsScreen).toBe(0);
    expect(mockRenders.managementSheet).toBe(0);
  });

  it('re-render each row and the header button at most once per flush interval', async () => {
    await renderDownloadsWhileDownloading();

    reportProgressAsNativeEvents();

    expect(mockRenders.rows).toBeGreaterThan(0);
    expect(mockRenders.rows).toBeLessThanOrEqual(PARALLEL_DOWNLOADS * FLUSHES);
    expect(mockRenders.headerButton).toBeLessThanOrEqual(FLUSHES);
  });

  it('still show every download’s latest progress', async () => {
    await renderDownloadsWhileDownloading();

    reportProgressAsNativeEvents();
    act(() => jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS));

    models.forEach((model, index) =>
      expect(
        useModelStore.getState().downloadStates[model.id]?.progress
      ).toBeCloseTo(finalProgressOf(index))
    );
    expect(screen.getByText('90%')).toBeTruthy();
  });

  it('re-render the screen when a download finishes', async () => {
    await renderDownloadsWhileDownloading();
    const [finishing] = models;

    for (const source of [
      finishing.modelPath,
      finishing.tokenizerPath,
      finishing.tokenizerConfigPath,
    ]) {
      await act(() => fetcher.finish(source));
      await releaseFetcher();
    }

    expect(mockRenders.downloadsScreen).toBeGreaterThan(0);
    expect(
      screen.getByText(`Downloading · ${PARALLEL_DOWNLOADS - 1}`)
    ).toBeTruthy();
    expect(screen.getByLabelText('Downloads, 14 in progress')).toBeTruthy();
  });
});
