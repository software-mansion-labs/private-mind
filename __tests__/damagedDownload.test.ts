import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactNativeBlobUtil from 'react-native-blob-util';
import Toast from 'react-native-toast-message';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher';
import * as modelRepository from '../database/modelRepository';
import { existingFiles, fileSizes } from '../__mocks__/expo-file-system';
import {
  ModelState,
  damagedDownloadCopy,
  resetDownloadAttempts,
  useModelStore,
} from '../store/modelStore';
import { downloadedCopyUri } from '../utils/downloadedCopy';
import { isVerifiedModelFile } from '../utils/modelFileIntegrity';
import { installFakeResourceFetcher } from './support/resourceFetcherFake';

jest.mock('../database/modelRepository');
jest.mock('../utils/Feedback', () => ({
  Feedback: { downloadComplete: jest.fn() },
}));

const WEIGHTS_URL =
  'https://huggingface.co/software-mansion/Qwen3-ExecuTorch/resolve/v0.11.0/qwen3_0_6b/xnnpack/qwen3_0_6b_8da4w.pte';
const PUBLISHED_SIZE = 472_000_000;
const PUBLISHED_SHA256 = 'a'.repeat(64);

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

const hash = ReactNativeBlobUtil.fs.hash as jest.Mock;

const downloadToTheEnd = async () => {
  const fetcher = installFakeResourceFetcher();
  const download = useModelStore.getState().downloadModel(model);
  await fetcher.finishEverything();
  await download;
  for (let round = 0; round < 20; round++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await AsyncStorage.clear();
  resetDownloadAttempts();
  useModelStore.setState({
    db: {} as never,
    models: [],
    downloadedModels: [],
    downloadStates: {},
  });
  (modelRepository.getAllModels as jest.Mock).mockResolvedValue([]);
  (modelRepository.updateModelDownloaded as jest.Mock).mockResolvedValue(
    undefined
  );
  const uri = downloadedCopyUri(WEIGHTS_URL);
  existingFiles.add(uri);
  fileSizes.set(uri, PUBLISHED_SIZE);
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => [
      {
        path: 'qwen3_0_6b/xnnpack/qwen3_0_6b_8da4w.pte',
        lfs: { oid: PUBLISHED_SHA256, size: PUBLISHED_SIZE },
      },
    ],
  })) as unknown as typeof fetch;
});

afterEach(() => {
  jest.restoreAllMocks();
  existingFiles.clear();
  fileSizes.clear();
});

describe('a finished model download', () => {
  it('is thrown away and offered again when its bytes differ from the published file', async () => {
    hash.mockResolvedValue('b'.repeat(64));

    await downloadToTheEnd();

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
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: damagedDownloadCopy(model.modelName),
        props: expect.objectContaining({ onRetry: expect.any(Function) }),
      })
    );
  });

  it('counts as downloaded and is remembered as verified when it matches', async () => {
    hash.mockResolvedValue(PUBLISHED_SHA256);

    await downloadToTheEnd();

    expect(modelRepository.updateModelDownloaded).toHaveBeenCalledWith(
      expect.anything(),
      model.id,
      1
    );
    expect(ExpoResourceFetcher.deleteResources).not.toHaveBeenCalled();
    await expect(isVerifiedModelFile(WEIGHTS_URL)).resolves.toBe(true);
  });
});
