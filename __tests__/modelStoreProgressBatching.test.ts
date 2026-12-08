import {
  ModelState,
  PROGRESS_FLUSH_INTERVAL_MS,
  pauseDownloadsForBackground,
  resetDownloadAttempts,
  resumeDownloadsAfterBackground,
  useModelStore,
} from '../store/modelStore';
import * as modelRepository from '../database/modelRepository';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { checkDownloadedModelFile } from '../utils/modelFileIntegrity';
import {
  flushMicrotasks,
  installFakeResourceFetcher,
  type FakeResourceFetcher,
} from './support/resourceFetcherFake';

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

const mockCheckFile = checkDownloadedModelFile as jest.Mock;

const PARALLEL_DOWNLOADS = 15;
const NATIVE_EVENT_INTERVAL_MS = 100;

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
const [first] = models;

let fetcher: FakeResourceFetcher;

const stateOf = (modelId: number) =>
  useModelStore.getState().downloadStates[modelId];

const startDownloads = async (...toStart: typeof models) => {
  const running = toStart.map((model) =>
    useModelStore.getState().downloadModel(model)
  );
  for (let round = 0; round < 5; round++) await fetcher.releaseSizeLookups();
  return running;
};

const finishAllSources = async (model: (typeof models)[number]) => {
  for (const source of [
    model.modelPath,
    model.tokenizerPath,
    model.tokenizerConfigPath,
  ]) {
    await fetcher.releaseSizeLookups();
    await fetcher.finish(source);
    await fetcher.releaseSizeLookups();
  }
  for (let round = 0; round < 5; round++) await flushMicrotasks();
};

const reportLateProgress = (source: string, progress: number) => {
  const call = (ResourceFetcher.fetch as jest.Mock).mock.calls.find(
    ([, fetched]) => fetched === source
  );
  call?.[0](progress);
};

const countStoreUpdates = () => {
  const counter = { updates: 0, unsubscribe: () => {} };
  counter.unsubscribe = useModelStore.subscribe(() => {
    counter.updates += 1;
  });
  return counter;
};

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  resetDownloadAttempts();
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  (modelRepository.getAllModels as jest.Mock).mockResolvedValue([]);
  (modelRepository.updateModelDownloaded as jest.Mock).mockResolvedValue(
    undefined
  );
  mockCheckFile.mockImplementation(async () => 'intact');
  fetcher = installFakeResourceFetcher();
  models.forEach((model) => fetcher.setSize(model.modelPath, 1_000_000));
  useModelStore.setState({
    db: {} as never,
    models,
    downloadedModels: [],
    downloadStates: {},
    updateConsent: { modelNames: [], overMobileData: false },
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe(`${PARALLEL_DOWNLOADS} downloads reporting progress at the same time`, () => {
  const MEASURED_MS = 10_000;

  const reportFor = async (durationMs: number) => {
    const ticks = durationMs / NATIVE_EVENT_INTERVAL_MS;
    for (let tick = 1; tick <= ticks; tick++) {
      models.forEach((model) =>
        fetcher.reportProgress(model.modelPath, (tick / ticks) * 0.9)
      );
      jest.advanceTimersByTime(NATIVE_EVENT_INTERVAL_MS);
    }
  };

  it('update the store at most once per flush interval in total', async () => {
    await startDownloads(...models);
    const counter = countStoreUpdates();

    await reportFor(MEASURED_MS);
    counter.unsubscribe();

    expect(counter.updates).toBeGreaterThan(0);
    expect(counter.updates).toBeLessThanOrEqual(
      MEASURED_MS / PROGRESS_FLUSH_INTERVAL_MS
    );
  });

  it('carry every download’s latest progress in that one update', async () => {
    await startDownloads(...models);

    models.forEach((model, index) =>
      fetcher.reportProgress(model.modelPath, 0.1 + index / 100)
    );
    models.forEach((model, index) =>
      fetcher.reportProgress(model.modelPath, 0.2 + index / 100)
    );
    const counter = countStoreUpdates();
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);
    counter.unsubscribe();

    expect(counter.updates).toBe(1);
    models.forEach((model, index) =>
      expect(stateOf(model.id)?.progress).toBeCloseTo(0.2 + index / 100)
    );
  });
});

describe('progress', () => {
  it('reaches the store within one flush interval', async () => {
    await startDownloads(first);

    fetcher.reportProgress(first.modelPath, 0.4);
    expect(stateOf(first.id)?.progress).toBe(0);

    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);
    expect(stateOf(first.id)).toEqual(
      expect.objectContaining({
        progress: 0.4,
        status: ModelState.Downloading,
      })
    );
  });

  it('never steps back when a smaller value arrives later', async () => {
    await startDownloads(first);

    fetcher.reportProgress(first.modelPath, 0.5);
    fetcher.reportProgress(first.modelPath, 0.3);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);
    fetcher.reportProgress(first.modelPath, 0.4);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);

    expect(stateOf(first.id)?.progress).toBe(0.5);
  });

  it('keeps estimating the download rate from the published samples', async () => {
    await startDownloads(first);

    fetcher.reportProgress(first.modelPath, 0.1);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);
    jest.advanceTimersByTime(1000 - PROGRESS_FLUSH_INTERVAL_MS);
    fetcher.reportProgress(first.modelPath, 0.2);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);

    expect(stateOf(first.id)?.rate).toBeCloseTo(0.1);
  });

  it('does not count a background pause into the rate', async () => {
    await startDownloads(first);

    fetcher.reportProgress(first.modelPath, 0.1);
    jest.advanceTimersByTime(1000);
    fetcher.reportProgress(first.modelPath, 0.2);
    jest.advanceTimersByTime(1000);
    const rateBeforePause = stateOf(first.id)?.rate;

    await pauseDownloadsForBackground();
    jest.advanceTimersByTime(60_000);
    await resumeDownloadsAfterBackground();
    fetcher.reportProgress(first.modelPath, 0.25);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);

    expect(stateOf(first.id)?.progress).toBe(0.25);
    expect(stateOf(first.id)?.rate).toBe(rateBeforePause);
  });
});

describe('status changes', () => {
  it('show a started download at once', async () => {
    useModelStore.getState().downloadModel(first);

    expect(stateOf(first.id)?.status).toBe(ModelState.Downloading);
  });

  it('show a finished download without waiting for the flush', async () => {
    await startDownloads(first);

    await finishAllSources(first);

    expect(stateOf(first.id)).toEqual(
      expect.objectContaining({ progress: 1, status: ModelState.Downloaded })
    );
  });

  it('show verifying without waiting for the flush', async () => {
    let finishHashing: (check: string) => void = () => {};
    mockCheckFile.mockImplementation(
      (_url: string, { onHashing }: { onHashing?: () => void }) => {
        onHashing?.();
        return new Promise((resolve) => (finishHashing = resolve));
      }
    );
    await startDownloads(first);

    await finishAllSources(first);

    expect(stateOf(first.id)).toEqual(
      expect.objectContaining({ verifying: true, progress: 1 })
    );
    finishHashing('intact');
  });

  it('show a cancelled download at once', async () => {
    await startDownloads(first);

    useModelStore.getState().cancelDownload(first);

    expect(stateOf(first.id)?.status).toBe(ModelState.NotStarted);
  });

  it('show a failed download at once', async () => {
    await startDownloads(first);

    await fetcher.fail(first.modelPath, new Error('HTTP 500'));
    for (let round = 0; round < 5; round++) await flushMicrotasks();

    expect(stateOf(first.id)?.status).toBe(ModelState.NotStarted);
  });
});

describe('progress still waiting for the flush', () => {
  it('does not bring a cancelled download back', async () => {
    await startDownloads(first);

    fetcher.reportProgress(first.modelPath, 0.6);
    await useModelStore.getState().cancelDownload(first);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);

    expect(stateOf(first.id)).toEqual({
      progress: 0,
      status: ModelState.NotStarted,
    });
  });

  it('does not undo a finished download', async () => {
    await startDownloads(first);

    fetcher.reportProgress(first.modelPath, 0.6);
    await finishAllSources(first);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);

    expect(stateOf(first.id)).toEqual(
      expect.objectContaining({ progress: 1, status: ModelState.Downloaded })
    );
  });

  it('does not hide the verifying state', async () => {
    mockCheckFile.mockImplementation(
      (_url: string, { onHashing }: { onHashing?: () => void }) => {
        onHashing?.();
        return new Promise(() => {});
      }
    );
    await startDownloads(first);

    await finishAllSources(first);
    reportLateProgress(first.modelPath, 0.99);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);

    expect(stateOf(first.id)).toEqual(
      expect.objectContaining({ verifying: true, progress: 1 })
    );
  });

  it('does not reset a failed download to downloading', async () => {
    await startDownloads(first);

    fetcher.reportProgress(first.modelPath, 0.6);
    await fetcher.fail(first.modelPath, new Error('HTTP 500'));
    for (let round = 0; round < 5; round++) await flushMicrotasks();
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);

    expect(stateOf(first.id)?.status).toBe(ModelState.NotStarted);
  });

  it('from a cancelled run does not leak into the download started after it', async () => {
    await startDownloads(first);
    fetcher.reportProgress(first.modelPath, 0.6);
    await useModelStore.getState().cancelDownload(first);

    await startDownloads(first);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);
    expect(stateOf(first.id)).toEqual(
      expect.objectContaining({ progress: 0, status: ModelState.Downloading })
    );

    fetcher.reportProgress(first.modelPath, 0.1);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);
    expect(stateOf(first.id)?.progress).toBe(0.1);
  });

  it('of one download is not dropped when another download finishes', async () => {
    const second = models[1];
    await startDownloads(first, second);

    fetcher.reportProgress(second.modelPath, 0.3);
    await finishAllSources(first);
    jest.advanceTimersByTime(PROGRESS_FLUSH_INTERVAL_MS);

    expect(stateOf(second.id)?.progress).toBe(0.3);
  });
});
