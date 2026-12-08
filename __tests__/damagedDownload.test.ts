import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactNativeBlobUtil from 'react-native-blob-util';
import Toast from 'react-native-toast-message';
import type { SQLiteDatabase } from 'expo-sqlite';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher';
import * as modelRepository from '../database/modelRepository';
import {
  existingFiles,
  fileModificationTimes,
  fileSizes,
} from '../__mocks__/expo-file-system';
import {
  ModelState,
  damagedDownloadCopy,
  damagedModelCopy,
  pauseModelDownloadsWhile,
  resetDownloadAttempts,
  useModelStore,
} from '../store/modelStore';
import { useLLMStore } from '../store/llmStore';
import { LLMEngine } from '../utils/llmEngine';
import { downloadedCopyUri } from '../utils/downloadedCopy';
import { noteModelLoadStarting } from '../utils/modelFileIntegrity';
import {
  installFakeResourceFetcher,
  type FakeResourceFetcher,
} from './support/resourceFetcherFake';

jest.mock('../database/modelRepository');
jest.mock('../utils/llmEngine', () => ({ LLMEngine: { load: jest.fn() } }));
jest.mock('../utils/Feedback', () => ({
  Feedback: { downloadComplete: jest.fn(), firstToken: jest.fn() },
}));
jest.mock('../utils/cpuSupport', () => ({
  cpuLacksLseAtomics: () => Promise.resolve(false),
}));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn().mockResolvedValue({ isConnected: true }) },
}));

const WEIGHTS_URL =
  'https://huggingface.co/software-mansion/Qwen3-ExecuTorch/resolve/v0.11.0/qwen3_0_6b/xnnpack/qwen3_0_6b_8da4w.pte';
const PUBLISHED_SIZE = 472_000_000;
const PUBLISHED_SHA256 = 'a'.repeat(64);
const DAMAGED_SHA256 = 'b'.repeat(64);

const model = {
  id: 3,
  modelName: 'Qwen 3 - 0.6B',
  source: 'remote' as const,
  isDownloaded: false,
  modelPath: WEIGHTS_URL,
  tokenizerPath: 'https://huggingface.co/x/y/resolve/v1/tokenizer.json',
  tokenizerConfigPath:
    'https://huggingface.co/x/y/resolve/v1/tokenizer_config.json',
};
const downloadedModel = { ...model, isDownloaded: true };

const hash = ReactNativeBlobUtil.fs.hash as jest.Mock;
const mockLoad = LLMEngine.load as jest.Mock;
const weightsUri = downloadedCopyUri(WEIGHTS_URL);

let fetcher: FakeResourceFetcher;

const settle = async () => {
  for (let round = 0; round < 20; round++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};

const finishDownload = async (download: Promise<unknown>) => {
  await fetcher.finishEverything();
  await download;
  await settle();
};

const lastToast = () => (Toast.show as jest.Mock).mock.calls.at(-1)?.[0];

const weightsFetches = () =>
  (ResourceFetcher.fetch as jest.Mock).mock.calls.filter(
    ([, source]) => source === WEIGHTS_URL
  ).length;

const DOWNLOADED_AT = 1_764_500_000_000;

const putWeightsOnDisk = (modifiedAt = DOWNLOADED_AT) => {
  existingFiles.add(weightsUri);
  fileSizes.set(weightsUri, PUBLISHED_SIZE);
  fileModificationTimes.set(weightsUri, modifiedAt);
};

const damageInPlace = () => {
  fileModificationTimes.set(weightsUri, DOWNLOADED_AT + 60_000);
  hash.mockResolvedValue(DAMAGED_SHA256);
};

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await AsyncStorage.clear();
  resetDownloadAttempts();
  useModelStore.setState({
    db: {} as never,
    models: [downloadedModel],
    downloadedModels: [],
    downloadStates: {},
  });
  useLLMStore.setState({
    isLoading: false,
    isGenerating: false,
    model: null,
    db: {} as SQLiteDatabase,
  });
  (modelRepository.getAllModels as jest.Mock).mockResolvedValue([model]);
  (modelRepository.updateModelDownloaded as jest.Mock).mockResolvedValue(
    undefined
  );
  (ExpoResourceFetcher.deleteResources as jest.Mock).mockImplementation(
    async (...sources: string[]) => {
      sources.forEach((source) =>
        existingFiles.delete(downloadedCopyUri(source))
      );
      fetcher.removeFromDisk(...sources);
    }
  );
  putWeightsOnDisk();
  hash.mockResolvedValue(PUBLISHED_SHA256);
  mockLoad.mockResolvedValue({
    configure: jest.fn(),
    generate: jest.fn(async () => ''),
    interrupt: jest.fn(),
    delete: jest.fn(),
    getMaxContextLength: jest.fn(() => 2048),
    setChatTemplateFlags: jest.fn(),
  });
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => [
      {
        path: 'qwen3_0_6b/xnnpack/qwen3_0_6b_8da4w.pte',
        lfs: { oid: PUBLISHED_SHA256, size: PUBLISHED_SIZE },
      },
    ],
  })) as unknown as typeof fetch;
  fetcher = installFakeResourceFetcher();
  const fakeFetch = (
    ResourceFetcher.fetch as jest.Mock
  ).getMockImplementation()!;
  (ResourceFetcher.fetch as jest.Mock).mockImplementation(
    async (report: (progress: number) => void, ...sources: string[]) => {
      const fetched = await fakeFetch(report, ...sources);
      if (sources.includes(WEIGHTS_URL)) putWeightsOnDisk();
      return fetched;
    }
  );
});

const storeActions = {
  discardDamagedModel: useModelStore.getState().discardDamagedModel,
  removeModelFiles: useModelStore.getState().removeModelFiles,
  downloadModel: useModelStore.getState().downloadModel,
};

afterEach(() => {
  jest.restoreAllMocks();
  useModelStore.setState(storeActions);
  existingFiles.clear();
  fileSizes.clear();
  fileModificationTimes.clear();
});

describe('a finished model download', () => {
  it('is thrown away and offered again when its bytes differ from the published file', async () => {
    hash.mockResolvedValue(DAMAGED_SHA256);

    await finishDownload(useModelStore.getState().downloadModel(model));

    expect(modelRepository.updateModelDownloaded).not.toHaveBeenCalledWith(
      expect.anything(),
      model.id,
      1
    );
    expect(ExpoResourceFetcher.deleteResources).toHaveBeenCalledWith(
      WEIGHTS_URL
    );
    expect(useModelStore.getState().downloadStates[model.id]?.status).toBe(
      ModelState.NotStarted
    );
    expect(lastToast()).toMatchObject({
      text1: damagedDownloadCopy(model.modelName),
      props: { onRetry: expect.any(Function) },
    });
  });

  it('counts as downloaded when it matches', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));

    expect(modelRepository.updateModelDownloaded).toHaveBeenCalledWith(
      expect.anything(),
      model.id,
      1
    );
    expect(ExpoResourceFetcher.deleteResources).not.toHaveBeenCalled();
  });

  it('says it is verifying while the file is being hashed, instead of sitting at 100 % with nothing happening', async () => {
    let finishHash!: (sha256: string) => void;
    let hashing = false;
    hash.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          hashing = true;
          finishHash = resolve;
        })
    );

    const download = useModelStore.getState().downloadModel(model);
    for (let round = 0; round < 50 && !hashing; round++) {
      await fetcher.releaseSizeLookups();
      for (const source of fetcher.activeSources()) {
        await fetcher.finish(source);
      }
      await settle();
    }

    expect(useModelStore.getState().downloadStates[model.id]).toMatchObject({
      status: ModelState.Downloading,
      progress: 1,
      verifying: true,
    });

    finishHash(PUBLISHED_SHA256);
    await download;
    expect(useModelStore.getState().downloadStates[model.id]).toMatchObject({
      status: ModelState.Downloaded,
    });
    expect(
      useModelStore.getState().downloadStates[model.id]?.verifying
    ).toBeFalsy();
  });
});

const holdHash = () => {
  const held = { hashing: false, finish: (_sha256: string) => {} };
  hash.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        held.hashing = true;
        held.finish = resolve;
      })
  );
  return held;
};

const waitUntil = async (condition: () => boolean) => {
  for (let round = 0; round < 50 && !condition(); round++) await settle();
};

const verifyingStage = () =>
  useModelStore.getState().downloadStates[model.id]?.verifying ?? false;

describe('a file downloaded by an older version, at app start', () => {
  beforeEach(() => {
    useModelStore.setState({ downloadedModels: [downloadedModel] });
  });

  it('is verified quietly, and a load requested meanwhile waits in the normal loading state', async () => {
    const held = holdHash();

    const background = useModelStore.getState().verifyModelFilesInBackground();
    await waitUntil(() => held.hashing);
    expect(useModelStore.getState().downloadStates[model.id]).toBeUndefined();

    const loading = useLLMStore.getState().loadModel(downloadedModel);
    await settle();
    expect(mockLoad).not.toHaveBeenCalled();
    expect(useLLMStore.getState()).toMatchObject({
      isLoading: true,
      model: downloadedModel,
    });

    held.finish(PUBLISHED_SHA256);
    await background;
    await loading;
    expect(verifyingStage()).toBe(false);
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(hash).toHaveBeenCalledTimes(1);
  });

  it('is removed in that stage when damaged, before ExecuTorch ever opens it', async () => {
    hash.mockResolvedValue(DAMAGED_SHA256);
    const discardDamagedModel = jest
      .spyOn(useModelStore.getState(), 'discardDamagedModel')
      .mockResolvedValue();

    await useModelStore.getState().verifyModelFilesInBackground();
    await useLLMStore.getState().loadModel(downloadedModel);

    expect(discardDamagedModel).toHaveBeenCalledWith(downloadedModel);
    expect(mockLoad).not.toHaveBeenCalled();
  });

  it('is never hashed by loadModel itself, which only waits for the stage', async () => {
    await useLLMStore.getState().loadModel(downloadedModel);
    await useLLMStore.getState().loadModel(downloadedModel, true);

    expect(hash).toHaveBeenCalledTimes(1);
    expect(mockLoad).toHaveBeenCalledTimes(2);
  });

  it('needs no stage when it is recorded and unchanged', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    useModelStore.setState({ downloadedModels: [downloadedModel] });
    hash.mockClear();
    const states: boolean[] = [];
    const unsubscribe = useModelStore.subscribe(() =>
      states.push(verifyingStage())
    );

    await useModelStore.getState().verifyModelFilesInBackground();
    await useLLMStore.getState().loadModel(downloadedModel);
    unsubscribe();

    expect(hash).not.toHaveBeenCalled();
    expect(states).not.toContain(true);
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });
});

describe('a file whose last load never finished, at app start', () => {
  beforeEach(() => {
    useModelStore.setState({ downloadedModels: [downloadedModel] });
  });

  it('is hashed again quietly even when recorded and unchanged, and the model waits for it', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    useModelStore.setState({ downloadedModels: [downloadedModel] });
    await noteModelLoadStarting(WEIGHTS_URL);
    const held = holdHash();

    const background = useModelStore.getState().verifyModelFilesInBackground();
    await waitUntil(() => held.hashing);
    expect(verifyingStage()).toBe(false);
    const loading = useLLMStore.getState().loadModel(downloadedModel);
    await settle();
    expect(mockLoad).not.toHaveBeenCalled();

    held.finish(PUBLISHED_SHA256);
    await background;
    await loading;
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem('unfinished_model_load')).toBe(null);
  });
});

describe('a load that ExecuTorch rejects', () => {
  it('has its file hashed again right away, without showing a verifying step', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    mockLoad.mockRejectedValue(new Error('Failed to load model: 35'));
    let verifyingDuringHash = true;
    hash.mockImplementation(async () => {
      verifyingDuringHash = verifyingStage();
      return PUBLISHED_SHA256;
    });

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(hash).toHaveBeenCalledTimes(2);
    expect(verifyingDuringHash).toBe(false);
  });
});

describe('the background pass at app start', () => {
  const OTHER_URL =
    'https://huggingface.co/software-mansion/Qwen3-ExecuTorch/resolve/v0.11.0/qwen3_0_6b/xnnpack/other_8da4w.pte';
  const lastUsedModel = { ...downloadedModel, id: 9, modelPath: OTHER_URL };

  it('verifies the last-used model first, so it is usually ready before the first message', async () => {
    const otherUri = downloadedCopyUri(OTHER_URL);
    existingFiles.add(otherUri);
    fileSizes.set(otherUri, PUBLISHED_SIZE);
    fileModificationTimes.set(otherUri, DOWNLOADED_AT);
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => [
        {
          path: 'qwen3_0_6b/xnnpack/qwen3_0_6b_8da4w.pte',
          lfs: { oid: PUBLISHED_SHA256, size: PUBLISHED_SIZE },
        },
        {
          path: 'qwen3_0_6b/xnnpack/other_8da4w.pte',
          lfs: { oid: PUBLISHED_SHA256, size: PUBLISHED_SIZE },
        },
      ],
    })) as unknown as typeof fetch;
    await AsyncStorage.setItem('last_used_model_id', String(lastUsedModel.id));
    useModelStore.setState({
      downloadedModels: [downloadedModel, lastUsedModel],
    });

    await useModelStore.getState().verifyModelFilesInBackground();

    expect(hash).toHaveBeenCalledTimes(2);
    expect(hash.mock.calls[0][0]).toContain('other_8da4w.pte');
  });
});

describe('re-checking a recorded file offline', () => {
  const goOffline = () => {
    global.fetch = jest.fn(async () => {
      throw new Error('The Internet connection appears to be offline.');
    }) as unknown as typeof fetch;
  };

  it('uses the sha256 stored at its first verification, and removes a damaged file', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    goOffline();
    hash.mockResolvedValue(DAMAGED_SHA256);
    await noteModelLoadStarting(WEIGHTS_URL);
    const discardDamagedModel = jest
      .spyOn(useModelStore.getState(), 'discardDamagedModel')
      .mockResolvedValue();

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(hash).toHaveBeenCalledTimes(2);
    expect(mockLoad).not.toHaveBeenCalled();
    expect(discardDamagedModel).toHaveBeenCalledWith(downloadedModel);
  });

  it('confirms an intact file offline and loads it', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    goOffline();
    await noteModelLoadStarting(WEIGHTS_URL);

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(hash).toHaveBeenCalledTimes(2);
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it('cannot check a never-verified file from an older version, and uses it', async () => {
    goOffline();

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(hash).not.toHaveBeenCalled();
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });
});

describe('rule 3: a downloaded file after a load that never finished', () => {
  it('is hashed again and removed when it was modified on disk after it was verified (F1)', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    damageInPlace();
    await noteModelLoadStarting(WEIGHTS_URL);
    const discardDamagedModel = jest
      .spyOn(useModelStore.getState(), 'discardDamagedModel')
      .mockResolvedValue();

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(hash).toHaveBeenCalledTimes(2);
    expect(mockLoad).not.toHaveBeenCalled();
    expect(discardDamagedModel).toHaveBeenCalledWith(downloadedModel);
  });

  it('is hashed again even when unchanged since it was verified, and loads when intact', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    await noteModelLoadStarting(WEIGHTS_URL);
    const discardDamagedModel = jest.spyOn(
      useModelStore.getState(),
      'discardDamagedModel'
    );

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(hash).toHaveBeenCalledTimes(2);
    expect(discardDamagedModel).not.toHaveBeenCalled();
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it('is removed when damaged with its size and modification time unchanged', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    hash.mockResolvedValue(DAMAGED_SHA256);
    await noteModelLoadStarting(WEIGHTS_URL);
    const discardDamagedModel = jest
      .spyOn(useModelStore.getState(), 'discardDamagedModel')
      .mockResolvedValue();

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(mockLoad).not.toHaveBeenCalled();
    expect(discardDamagedModel).toHaveBeenCalledWith(downloadedModel);
  });
});

describe('rule 3: a downloaded file that ExecuTorch rejects', () => {
  it('is hashed again even when unchanged, and keeps the usual message when intact', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    mockLoad.mockRejectedValue(new Error('Failed to load model: 35'));
    const discardDamagedModel = jest.spyOn(
      useModelStore.getState(),
      'discardDamagedModel'
    );

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(hash).toHaveBeenCalledTimes(2);
    expect(discardDamagedModel).not.toHaveBeenCalled();
    expect(lastToast()?.text1).toContain('could not be loaded');
  });

  it('is removed when damaged with its size and modification time unchanged', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    hash.mockResolvedValue(DAMAGED_SHA256);
    mockLoad.mockRejectedValue(new Error('Failed to load model: 35'));
    const discardDamagedModel = jest
      .spyOn(useModelStore.getState(), 'discardDamagedModel')
      .mockResolvedValue();

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(discardDamagedModel).toHaveBeenCalledWith(downloadedModel);
  });
});

describe('rule 4: a healthy load of a verified file', () => {
  it('hashes nothing', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(hash).toHaveBeenCalledTimes(1);
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it('hashes again before loading when the file changed on disk since it was verified', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    damageInPlace();
    const discardDamagedModel = jest
      .spyOn(useModelStore.getState(), 'discardDamagedModel')
      .mockResolvedValue();

    await useLLMStore.getState().loadModel(downloadedModel);

    expect(hash).toHaveBeenCalledTimes(2);
    expect(mockLoad).not.toHaveBeenCalled();
    expect(discardDamagedModel).toHaveBeenCalledWith(downloadedModel);
  });
});

describe('a download that finds the verified file already in place', () => {
  it('neither hashes it again nor shows Verifying', async () => {
    await finishDownload(useModelStore.getState().downloadModel(model));
    resetDownloadAttempts();
    const states: unknown[] = [];
    const unsubscribe = useModelStore.subscribe((state) =>
      states.push(state.downloadStates[model.id]?.verifying)
    );

    await finishDownload(useModelStore.getState().downloadModel(model));
    unsubscribe();

    expect(hash).toHaveBeenCalledTimes(1);
    expect(states).not.toContain(true);
  });
});

describe('Retry on a damaged-file toast', () => {
  it('downloads the model again after it was removed as damaged on the phone', async () => {
    await useModelStore.getState().discardDamagedModel(downloadedModel);
    expect(lastToast()?.text1).toBe(damagedModelCopy(model.modelName));
    expect(existingFiles.has(weightsUri)).toBe(false);

    const retry = lastToast().props.onRetry();
    putWeightsOnDisk();
    await finishDownload(retry);

    expect(weightsFetches()).toBe(1);
    expect(modelRepository.updateModelDownloaded).toHaveBeenLastCalledWith(
      expect.anything(),
      model.id,
      1
    );
  });

  it('downloads the model again after a damaged download', async () => {
    hash
      .mockResolvedValueOnce(DAMAGED_SHA256)
      .mockResolvedValueOnce(DAMAGED_SHA256);
    await finishDownload(useModelStore.getState().downloadModel(model));
    expect(lastToast()?.text1).toBe(damagedDownloadCopy(model.modelName));

    const retry = lastToast().props.onRetry();
    putWeightsOnDisk();
    await finishDownload(retry);

    expect(weightsFetches()).toBe(3);
    expect(modelRepository.updateModelDownloaded).toHaveBeenLastCalledWith(
      expect.anything(),
      model.id,
      1
    );
  });
});

describe('a download whose weights arrive damaged', () => {
  const download = () => useModelStore.getState().downloadModel(model);
  const downloadState = () => useModelStore.getState().downloadStates[model.id];
  const damagedToasts = () =>
    (Toast.show as jest.Mock).mock.calls.filter(
      ([toast]) => toast.text1 === damagedDownloadCopy(model.modelName)
    ).length;

  const driveUntilRefetching = async () => {
    for (let round = 0; round < 50; round++) {
      await fetcher.releaseSizeLookups();
      const refetching =
        fetcher.timesDownloaded(WEIGHTS_URL) === 2 &&
        fetcher.activeSources().includes(WEIGHTS_URL);
      if (refetching) return;
      for (const source of fetcher.activeSources()) {
        await fetcher.finish(source);
      }
      await settle();
    }
    throw new Error('the damaged weights were never fetched again');
  };

  it('fetches them again from scratch by itself and counts the model as downloaded when the new copy matches', async () => {
    hash.mockResolvedValueOnce(DAMAGED_SHA256);

    await finishDownload(download());

    expect(fetcher.timesDownloaded(WEIGHTS_URL)).toBe(2);
    expect(ExpoResourceFetcher.deleteResources).toHaveBeenCalledWith(
      WEIGHTS_URL
    );
    expect(modelRepository.updateModelDownloaded).toHaveBeenCalledWith(
      expect.anything(),
      model.id,
      1
    );
    expect(damagedToasts()).toBe(0);
    expect(downloadState()?.status).toBe(ModelState.Downloaded);
  });

  it('fetches them only once more, then removes the second damaged copy and offers a retry', async () => {
    hash.mockResolvedValue(DAMAGED_SHA256);

    await finishDownload(download());

    expect(fetcher.timesDownloaded(WEIGHTS_URL)).toBe(2);
    expect(ExpoResourceFetcher.deleteResources).toHaveBeenCalledTimes(2);
    expect(existingFiles.has(weightsUri)).toBe(false);
    expect(damagedToasts()).toBe(1);
    expect(downloadState()?.status).toBe(ModelState.NotStarted);
    expect(modelRepository.updateModelDownloaded).not.toHaveBeenCalledWith(
      expect.anything(),
      model.id,
      1
    );
  });

  it('shows the second fetch as a download starting from zero, not as a verifying step stuck at 100 %', async () => {
    hash.mockResolvedValueOnce(DAMAGED_SHA256);
    const downloading = download();

    await driveUntilRefetching();
    expect(downloadState()).toMatchObject({
      status: ModelState.Downloading,
      progress: 0,
    });
    expect(downloadState()?.verifying).toBeFalsy();

    fetcher.reportProgress(WEIGHTS_URL, 0.5);
    expect(downloadState()).toMatchObject({
      status: ModelState.Downloading,
      progress: 0.5,
    });

    await finishDownload(downloading);
    expect(downloadState()?.status).toBe(ModelState.Downloaded);
  });

  it('stops when cancelled during the second fetch, without a toast and without a third fetch', async () => {
    hash.mockResolvedValue(DAMAGED_SHA256);
    const downloading = download();

    await driveUntilRefetching();
    await useModelStore.getState().cancelDownload(model);
    await finishDownload(downloading);

    expect(fetcher.timesDownloaded(WEIGHTS_URL)).toBe(2);
    expect(damagedToasts()).toBe(0);
    expect(downloadState()?.status).toBe(ModelState.NotStarted);
    expect(modelRepository.updateModelDownloaded).not.toHaveBeenCalledWith(
      expect.anything(),
      model.id,
      1
    );
  });

  it('pauses and resumes the second fetch like any download while a priority download runs', async () => {
    hash.mockResolvedValueOnce(DAMAGED_SHA256);
    const downloading = download();
    await driveUntilRefetching();

    let finishPriorityWork = () => {};
    const priority = pauseModelDownloadsWhile(
      () =>
        new Promise<void>((resolve) => {
          finishPriorityWork = resolve;
        })
    );
    await settle();
    expect(ExpoResourceFetcher.pauseFetching).toHaveBeenCalledWith(WEIGHTS_URL);
    expect(ExpoResourceFetcher.resumeFetching).not.toHaveBeenCalled();

    finishPriorityWork();
    await priority;
    expect(ExpoResourceFetcher.resumeFetching).toHaveBeenCalledWith(
      WEIGHTS_URL
    );

    await finishDownload(downloading);
    expect(downloadState()?.status).toBe(ModelState.Downloaded);
  });
});
