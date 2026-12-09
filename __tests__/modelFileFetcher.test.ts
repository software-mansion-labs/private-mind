jest.unmock('../utils/modelFileFetcher');

import { download } from 'react-native-executorch';
import {
  ModelFileFetcher,
  ModelFileFetchErrorCode,
  downloadedPathOf,
} from '../utils/modelFileFetcher';

const mockFiles = new Set<string>();

jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: {
    fs: {
      exists: jest.fn(
        async (path: string) =>
          mockFiles.has(path) ||
          [...mockFiles].some((file) => file.startsWith(`${path}/`))
      ),
      unlink: jest.fn(async (path: string) => {
        mockFiles.delete(path);
      }),
      ls: jest.fn(async (directory: string) =>
        [...mockFiles]
          .filter((path) => path.startsWith(`${directory}/`))
          .map((path) => path.slice(directory.length + 1))
      ),
    },
  },
}));

jest.mock('../utils/splashState', () => ({
  firstScreenAlreadyDrawn: jest.fn(async () => undefined),
}));

const MODEL_URL = 'https://huggingface.co/org/repo/resolve/v1.0.0/model.pte';
const TOKENIZER_URL =
  'https://huggingface.co/org/repo/resolve/v1.0.0/tokenizer.json';
const CACHE = '/rne-cache/react-native-executorch';
const MODEL_PATH = `${CACHE}/model.pte`;
const TOKENIZER_PATH = `${CACHE}/tokenizer.json`;
const PRE_RNE_1_MODEL_PATH =
  '/documents/react-native-executorch/huggingface.co_org_repo_resolve_v1.0.0_model.pte';

interface Transfer {
  sources: string[];
  signal: AbortSignal;
  onProgress?: (progress: number) => void;
  finish: () => void;
}

let transfers: Transfer[] = [];
const mockDownload = download as unknown as jest.Mock;

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(() => {
  mockFiles.clear();
  transfers = [];
  mockDownload.mockReset();
  mockDownload.mockImplementation(
    (
      sources: string[],
      options: {
        signal: AbortSignal;
        onProgress?: (progress: number) => void;
      }
    ) =>
      new Promise<string[]>((resolve, reject) => {
        options.signal.addEventListener('abort', () =>
          reject(new Error('aborted'))
        );
        transfers.push({
          sources,
          signal: options.signal,
          onProgress: options.onProgress,
          finish: () => {
            const paths = sources.map(
              (source) => `${CACHE}/${source.split('/').pop()}`
            );
            paths.forEach((path) => mockFiles.add(path));
            resolve(paths);
          },
        });
      })
  );
});

describe('fetching model files', () => {
  it('returns files already in the cache without downloading', async () => {
    mockFiles.add(MODEL_PATH);
    const onProgress = jest.fn();

    await expect(
      ModelFileFetcher.fetch(onProgress, MODEL_URL)
    ).resolves.toEqual([MODEL_PATH]);
    expect(mockDownload).not.toHaveBeenCalled();
    expect(onProgress).toHaveBeenCalledWith(1);
  });

  it('keeps using a file downloaded before RNE 1.0 instead of fetching it again', async () => {
    mockFiles.add(PRE_RNE_1_MODEL_PATH);

    await expect(ModelFileFetcher.fetch(() => {}, MODEL_URL)).resolves.toEqual([
      PRE_RNE_1_MODEL_PATH,
    ]);
    await expect(downloadedPathOf(MODEL_URL)).resolves.toBe(
      PRE_RNE_1_MODEL_PATH
    );
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it('downloads missing files and reports progress', async () => {
    const onProgress = jest.fn();
    const fetching = ModelFileFetcher.fetch(
      onProgress,
      MODEL_URL,
      TOKENIZER_URL
    );
    await flush();

    transfers[0].onProgress?.(0.5);
    transfers[0].finish();

    await expect(fetching).resolves.toEqual([MODEL_PATH, TOKENIZER_PATH]);
    expect(onProgress).toHaveBeenCalledWith(0.5);
  });

  it('refuses a second fetch of a file that is already downloading', async () => {
    const first = ModelFileFetcher.fetch(() => {}, MODEL_URL);
    await flush();

    await expect(
      ModelFileFetcher.fetch(() => {}, MODEL_URL)
    ).rejects.toMatchObject({ code: ModelFileFetchErrorCode.InProgress });

    transfers[0].finish();
    await first;
  });
});

describe('pausing and resuming', () => {
  it('stops the transfer on pause and finishes the same fetch after resume', async () => {
    const fetching = ModelFileFetcher.fetch(() => {}, MODEL_URL);
    await flush();

    await ModelFileFetcher.pauseFetching(MODEL_URL);
    expect(transfers[0].signal.aborted).toBe(true);

    await ModelFileFetcher.resumeFetching(MODEL_URL);
    expect(transfers).toHaveLength(2);
    transfers[1].finish();

    await expect(fetching).resolves.toEqual([MODEL_PATH]);
  });

  it('refuses to pause twice or resume a running download', async () => {
    const fetching = ModelFileFetcher.fetch(() => {}, MODEL_URL);
    await flush();

    await expect(
      ModelFileFetcher.resumeFetching(MODEL_URL)
    ).rejects.toMatchObject({ code: ModelFileFetchErrorCode.AlreadyOngoing });
    await ModelFileFetcher.pauseFetching(MODEL_URL);
    await expect(
      ModelFileFetcher.pauseFetching(MODEL_URL)
    ).rejects.toMatchObject({ code: ModelFileFetchErrorCode.AlreadyPaused });

    await ModelFileFetcher.resumeFetching(MODEL_URL);
    transfers[1].finish();
    await fetching;
  });
});

describe('cancelling', () => {
  it('rejects the fetch as interrupted and deletes the partial file', async () => {
    const fetching = ModelFileFetcher.fetch(() => {}, MODEL_URL);
    const settled = fetching.catch((error) => error);
    await flush();
    mockFiles.add(`${MODEL_PATH}.partial`);

    await ModelFileFetcher.cancelFetching(MODEL_URL);

    await expect(settled).resolves.toMatchObject({
      code: ModelFileFetchErrorCode.Interrupted,
    });
    expect(mockFiles.has(`${MODEL_PATH}.partial`)).toBe(false);
    await expect(
      ModelFileFetcher.pauseFetching(MODEL_URL)
    ).rejects.toMatchObject({ code: ModelFileFetchErrorCode.NotActive });
  });

  it('says nothing is downloading when there is no such download', async () => {
    await expect(
      ModelFileFetcher.cancelFetching(MODEL_URL)
    ).rejects.toMatchObject({ code: ModelFileFetchErrorCode.NotActive });
  });
});

describe('files on disk', () => {
  it('lists finished files from the cache and the pre-RNE 1.0 directory', async () => {
    mockFiles.add(MODEL_PATH);
    mockFiles.add(`${TOKENIZER_PATH}.partial`);
    mockFiles.add(`${CACHE}/.DS_Store`);
    mockFiles.add(PRE_RNE_1_MODEL_PATH);

    await expect(ModelFileFetcher.listDownloadedFiles()).resolves.toEqual([
      `file://${MODEL_PATH}`,
      `file://${PRE_RNE_1_MODEL_PATH}`,
    ]);
  });

  it('deletes both the cached and the pre-RNE 1.0 copy of a file', async () => {
    mockFiles.add(MODEL_PATH);
    mockFiles.add(PRE_RNE_1_MODEL_PATH);

    await ModelFileFetcher.deleteResources(MODEL_URL);

    expect(mockFiles.size).toBe(0);
  });

  it('counts a file as downloaded under the name the engine gives it', async () => {
    mockFiles.add(MODEL_PATH);
    mockFiles.add(TOKENIZER_PATH);

    await expect(
      ModelFileFetcher.isDownloaded(MODEL_URL, TOKENIZER_URL)
    ).resolves.toBe(true);
    await expect(
      ModelFileFetcher.isDownloaded(MODEL_URL, `${MODEL_URL}.missing`)
    ).resolves.toBe(false);
  });

  it('keeps the Android voice downloaded before RNE 1.0, which now ships unchanged under another tag', async () => {
    const reverb = 'https://huggingface.co/software-mansion/Reverb-TTS/resolve';
    const backbone = 'model/executorch/xnnpack/int8a8/reverb_xnnpack_8da8w.pte';
    const downloadedBefore =
      '/documents/react-native-executorch/huggingface.co_software-mansion_Reverb-TTS_resolve_v1.0.0_model_executorch_xnnpack_int8a8_reverb_xnnpack_8da8w.pte';
    mockFiles.add(downloadedBefore);

    await expect(
      downloadedPathOf(`${reverb}/v0.11.1/${backbone}`)
    ).resolves.toBe(downloadedBefore);
  });
});
