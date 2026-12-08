import {
  embeddingModelNeedsDownloadPrompt,
  useEmbeddingModelStore,
  whenEmbeddingStatusKnown,
} from '../store/embeddingModelStore';
import type { OPSQLiteVectorStore } from '@react-native-rag/op-sqlite';
import {
  ResourceFetcher,
  RnExecutorchError,
  RnExecutorchErrorCode,
} from 'react-native-executorch/legacy';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';
import { pauseModelDownloadsWhile } from '../store/modelStore';
import { LFM_2_5_EMBEDDING_MODEL_FILE } from '../constants/embedding-model';

jest.mock('../store/modelStore', () => ({
  pauseModelDownloadsWhile: jest.fn((work: () => Promise<unknown>) => work()),
}));

const settle = async () => {
  for (let round = 0; round < 10; round += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};

const makeStore = (load: jest.Mock) =>
  ({ load }) as unknown as OPSQLiteVectorStore;

const createDeferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  useEmbeddingModelStore.setState({ status: 'unknown', progress: 0 });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('embeddingModelStore.ensureReady', () => {
  it('returns true immediately without loading when already ready', async () => {
    useEmbeddingModelStore.setState({ status: 'ready', progress: 1 });
    const load = jest.fn();

    const ready = await useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));

    expect(ready).toBe(true);
    expect(load).not.toHaveBeenCalled();
  });

  it('downloads then marks the model ready on success', async () => {
    const load = jest.fn().mockResolvedValue(undefined);

    const ready = await useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));

    expect(ready).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(useEmbeddingModelStore.getState().status).toBe('ready');
    expect(useEmbeddingModelStore.getState().progress).toBe(1);
  });

  it('sets an error status when the download fails (no network / no space / interrupted)', async () => {
    const load = jest
      .fn()
      .mockRejectedValue(new Error('Network request failed'));

    const ready = await useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));

    expect(ready).toBe(false);
    expect(useEmbeddingModelStore.getState().status).toBe('error');
    expect(useEmbeddingModelStore.getState().progress).toBe(0);
    expect(console.error).toHaveBeenCalled();
  });

  it('reports downloading status while the download is in flight', async () => {
    const deferred = createDeferred<void>();
    const load = jest.fn().mockReturnValue(deferred.promise);

    const pending = useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));

    expect(useEmbeddingModelStore.getState().status).toBe('downloading');
    expect(useEmbeddingModelStore.getState().progress).toBe(0);

    deferred.resolve();
    await pending;
    expect(useEmbeddingModelStore.getState().status).toBe('ready');
  });

  it('single-flights concurrent calls so the model downloads only once', async () => {
    const deferred = createDeferred<void>();
    const load = jest.fn().mockReturnValue(deferred.promise);
    const store = makeStore(load);

    const first = useEmbeddingModelStore.getState().ensureReady(store);
    const second = useEmbeddingModelStore.getState().ensureReady(store);

    deferred.resolve();
    const [a, b] = await Promise.all([first, second]);

    expect(a).toBe(true);
    expect(b).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('allows a fresh retry after a failed download', async () => {
    const load = jest
      .fn()
      .mockRejectedValueOnce(new Error('No space left on device'))
      .mockResolvedValueOnce(undefined);
    const store = makeStore(load);

    const first = await useEmbeddingModelStore.getState().ensureReady(store);
    expect(first).toBe(false);
    expect(useEmbeddingModelStore.getState().status).toBe('error');

    const second = await useEmbeddingModelStore.getState().ensureReady(store);
    expect(second).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
    expect(useEmbeddingModelStore.getState().status).toBe('ready');
  });
});

describe('embeddingModelStore and the chat model downloads', () => {
  const pauseWhile = pauseModelDownloadsWhile as jest.Mock;
  const listDownloadedFiles =
    ExpoResourceFetcher.listDownloadedFiles as jest.Mock;

  beforeEach(() => pauseWhile.mockClear());

  it('pauses the chat model downloads while the search model downloads and loads', async () => {
    listDownloadedFiles.mockResolvedValue([]);
    const load = jest.fn().mockResolvedValue(undefined);

    const ready = await useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));

    expect(ready).toBe(true);
    expect(pauseWhile).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('leaves the chat model downloads running when the search model is already on the phone', async () => {
    listDownloadedFiles.mockResolvedValue([
      `file:///docs/react-native-executorch/${LFM_2_5_EMBEDDING_MODEL_FILE}`,
    ]);
    const load = jest.fn().mockResolvedValue(undefined);

    const ready = await useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));

    expect(ready).toBe(true);
    expect(pauseWhile).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(1);
    listDownloadedFiles.mockResolvedValue([]);
  });
});

describe('embeddingModelStore.cancelDownload', () => {
  const fetch = ResourceFetcher.fetch as jest.Mock;
  const cancelFetching = ExpoResourceFetcher.cancelFetching as jest.Mock;

  it('returns to not downloaded instead of an error after the user cancels', async () => {
    const fetching = createDeferred<string[] | null>();
    fetch.mockReturnValueOnce(fetching.promise);
    const load = jest.fn();

    const ready = useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));
    await settle();
    await useEmbeddingModelStore.getState().cancelDownload();
    fetching.resolve(null);

    expect(await ready).toBe(false);
    expect(cancelFetching).toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
    expect(useEmbeddingModelStore.getState().status).toBe('not_downloaded');
    expect(console.error).not.toHaveBeenCalled();
  });

  it('resets the status as soon as the user cancels, before the fetch settles', async () => {
    const fetching = createDeferred<string[] | null>();
    fetch.mockReturnValueOnce(fetching.promise);

    const ready = useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(jest.fn()));
    await settle();
    const cancelling = useEmbeddingModelStore.getState().cancelDownload();

    expect(useEmbeddingModelStore.getState().status).toBe('not_downloaded');
    expect(useEmbeddingModelStore.getState().progress).toBe(0);

    await cancelling;
    fetching.resolve(null);
    await ready;
  });

  it('retries the cancel until the fetcher registers the download', async () => {
    const fetching = createDeferred<string[] | null>();
    fetch.mockReturnValueOnce(fetching.promise);
    cancelFetching.mockClear();
    cancelFetching.mockRejectedValueOnce(
      new RnExecutorchError(
        RnExecutorchErrorCode.ResourceFetcherNotActive,
        'Not active yet'
      )
    );

    const ready = useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(jest.fn()));
    await settle();
    await useEmbeddingModelStore.getState().cancelDownload();

    expect(cancelFetching).toHaveBeenCalledTimes(2);
    fetching.resolve(null);
    await ready;
  });

  it('ignores progress reported after the cancel', async () => {
    const fetching = createDeferred<string[] | null>();
    let report: (progress: number) => void = () => {};
    fetch.mockImplementationOnce((onProgress) => {
      report = onProgress;
      return fetching.promise;
    });

    const ready = useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(jest.fn()));
    await useEmbeddingModelStore.getState().cancelDownload();
    report(0.5);

    expect(useEmbeddingModelStore.getState().progress).toBe(0);
    fetching.resolve(null);
    await ready;
  });

  it('does not load the model when the fetch finishes after the cancel', async () => {
    const fetching = createDeferred<string[] | null>();
    fetch.mockReturnValueOnce(fetching.promise);
    const load = jest.fn();

    const ready = useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));
    await useEmbeddingModelStore.getState().cancelDownload();
    fetching.resolve(['/model', '/tokenizer']);

    expect(await ready).toBe(false);
    expect(load).not.toHaveBeenCalled();
    expect(useEmbeddingModelStore.getState().status).toBe('not_downloaded');
  });

  it('starts a new download only after the cancelled one has settled', async () => {
    const cancelled = createDeferred<string[] | null>();
    fetch.mockReset();
    fetch.mockReturnValueOnce(cancelled.promise);
    fetch.mockResolvedValueOnce(['/model', '/tokenizer']);
    const load = jest.fn().mockResolvedValue(undefined);

    const first = useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));
    await settle();
    await useEmbeddingModelStore.getState().cancelDownload();
    const second = useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));

    expect(useEmbeddingModelStore.getState().status).toBe('downloading');
    expect(fetch).toHaveBeenCalledTimes(1);

    cancelled.resolve(null);

    expect(await first).toBe(false);
    expect(await second).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(useEmbeddingModelStore.getState().status).toBe('ready');
  });

  it('lets the load finish when the files have already arrived', async () => {
    const loading = createDeferred<void>();
    fetch.mockResolvedValueOnce(['/model', '/tokenizer']);
    const load = jest.fn(() => loading.promise);

    const ready = useEmbeddingModelStore
      .getState()
      .ensureReady(makeStore(load));
    await settle();
    expect(load).toHaveBeenCalled();

    await useEmbeddingModelStore.getState().cancelDownload();
    loading.resolve();

    expect(await ready).toBe(true);
    expect(useEmbeddingModelStore.getState().status).toBe('ready');
  });

  it('does nothing when no download is running', async () => {
    cancelFetching.mockClear();

    await useEmbeddingModelStore.getState().cancelDownload();

    expect(cancelFetching).not.toHaveBeenCalled();
  });
});

describe('whenEmbeddingStatusKnown', () => {
  it('resolves at once when the status is already known', async () => {
    useEmbeddingModelStore.setState({ status: 'ready' });
    await expect(whenEmbeddingStatusKnown()).resolves.toBe('ready');
  });

  it('waits through the unknown window until the provider settles', async () => {
    const pending = whenEmbeddingStatusKnown();
    useEmbeddingModelStore.setState({ status: 'ready' });
    await expect(pending).resolves.toBe('ready');
  });

  it('gives up as unknown when nothing ever settles', async () => {
    jest.useFakeTimers();
    try {
      const pending = whenEmbeddingStatusKnown(50);
      jest.advanceTimersByTime(50);
      await expect(pending).resolves.toBe('unknown');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('embeddingModelNeedsDownloadPrompt', () => {
  it.each(['not_downloaded', 'downloading', 'error'] as const)(
    'prompts for %s',
    (status) => {
      expect(embeddingModelNeedsDownloadPrompt(status)).toBe(true);
    }
  );

  it.each(['ready', 'unknown'] as const)('stays quiet for %s', (status) => {
    expect(embeddingModelNeedsDownloadPrompt(status)).toBe(false);
  });
});
