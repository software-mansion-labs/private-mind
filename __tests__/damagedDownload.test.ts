import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactNativeBlobUtil from 'react-native-blob-util';
import Toast from 'react-native-toast-message';
import type { SQLiteDatabase } from 'expo-sqlite';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher';
import * as modelRepository from '../database/modelRepository';
import { existingFiles, fileSizes } from '../__mocks__/expo-file-system';
import {
  ModelState,
  damagedDownloadCopy,
  damagedModelCopy,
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

const putWeightsOnDisk = () => {
  existingFiles.add(weightsUri);
  fileSizes.set(weightsUri, PUBLISHED_SIZE);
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
});

afterEach(() => {
  jest.restoreAllMocks();
  existingFiles.clear();
  fileSizes.clear();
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

describe('a downloaded file that is damaged later', () => {
  it('is checked again when a load of it never finished, although it was intact when downloaded (F1)', async () => {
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
    hash.mockResolvedValueOnce(DAMAGED_SHA256);
    await finishDownload(useModelStore.getState().downloadModel(model));
    expect(lastToast()?.text1).toBe(damagedDownloadCopy(model.modelName));

    const retry = lastToast().props.onRetry();
    putWeightsOnDisk();
    await finishDownload(retry);

    expect(weightsFetches()).toBe(2);
    expect(modelRepository.updateModelDownloaded).toHaveBeenLastCalledWith(
      expect.anything(),
      model.id,
      1
    );
  });
});
