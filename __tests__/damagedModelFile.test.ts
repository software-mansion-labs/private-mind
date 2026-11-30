import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactNativeBlobUtil from 'react-native-blob-util';
import Toast from 'react-native-toast-message';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';
import type { SQLiteDatabase } from 'expo-sqlite';
import {
  existingFiles,
  fileModificationTimes,
  fileSizes,
} from '../__mocks__/expo-file-system';
import { useLLMStore } from '../store/llmStore';
import { useModelStore } from '../store/modelStore';
import { LLMEngine } from '../utils/llmEngine';
import { downloadedCopyUri } from '../utils/downloadedCopy';
import {
  checkDownloadedModelFile,
  checkModelFileAfterRejectedLoad,
  checkModelFileBeforeLoad,
  noteModelLoadStarting,
  publishedListingOf,
} from '../utils/modelFileIntegrity';

jest.mock('../utils/llmEngine', () => ({ LLMEngine: { load: jest.fn() } }));
jest.mock('../utils/Feedback', () => ({
  Feedback: { firstToken: jest.fn(), downloadComplete: jest.fn() },
}));
jest.mock('../utils/cpuSupport', () => ({
  cpuLacksLseAtomics: () => Promise.resolve(false),
}));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn().mockResolvedValue({ isConnected: true }) },
}));

const WEIGHTS_URL =
  'https://huggingface.co/software-mansion/LFM2.5-ExecuTorch/resolve/v0.11.0/vl_450m/xnnpack/lfm_2_5_vl_450m_xnnpack_8da4w.pte';
const PUBLISHED_SIZE = 648_867_584;
const PUBLISHED_SHA256 =
  'd60e6b54cd05d7b5d23465e39dda336c4b156d1cf8f32528a49595c6d953ed16';
const LISTING_URL =
  'https://huggingface.co/api/models/software-mansion/LFM2.5-ExecuTorch/tree/v0.11.0/vl_450m/xnnpack';

const model = {
  id: 7,
  modelName: 'LFM 2.5 VL - 450M',
  source: 'remote' as const,
  isDownloaded: true,
  modelPath: WEIGHTS_URL,
  tokenizerPath: 'https://huggingface.co/x/y/resolve/v1/tokenizer.json',
  tokenizerConfigPath:
    'https://huggingface.co/x/y/resolve/v1/tokenizer_config.json',
  thinking: false,
};

const hash = ReactNativeBlobUtil.fs.hash as jest.Mock;
const mockLoad = LLMEngine.load as jest.Mock;
const fetchMock = jest.fn();

const publishHuggingFaceListing = () =>
  fetchMock.mockImplementation(async (url: string) => ({
    ok: url === LISTING_URL,
    json: async () => [
      { type: 'file', path: 'vl_450m/xnnpack/config.json', size: 2128 },
      {
        type: 'file',
        path: 'vl_450m/xnnpack/lfm_2_5_vl_450m_xnnpack_8da4w.pte',
        size: PUBLISHED_SIZE,
        lfs: { oid: PUBLISHED_SHA256, size: PUBLISHED_SIZE },
      },
    ],
  }));

const DOWNLOADED_AT = 1_764_500_000_000;

const putWeightsOnDisk = (
  size = PUBLISHED_SIZE,
  modifiedAt = DOWNLOADED_AT
) => {
  const uri = downloadedCopyUri(WEIGHTS_URL);
  existingFiles.add(uri);
  fileSizes.set(uri, size);
  fileModificationTimes.set(uri, modifiedAt);
};

const engine = {
  configure: jest.fn(),
  generate: jest.fn(async () => ''),
  interrupt: jest.fn(),
  delete: jest.fn(),
  getMaxContextLength: jest.fn(() => 2048),
  getGeneratedTokenCount: jest.fn(() => 0),
  lastGenerationStalled: jest.fn(() => false),
  setChatTemplateFlags: jest.fn(),
};

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await AsyncStorage.clear();
  existingFiles.clear();
  fileSizes.clear();
  fileModificationTimes.clear();
  global.fetch = fetchMock as unknown as typeof fetch;
  publishHuggingFaceListing();
  hash.mockResolvedValue(PUBLISHED_SHA256);
  mockLoad.mockResolvedValue(engine);
  useLLMStore.setState({
    isLoading: false,
    isGenerating: false,
    model: null,
    db: {} as SQLiteDatabase,
  });
  useModelStore.setState({ db: {} as never, models: [model] });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the published copy of a model file', () => {
  it('is listed next to the file in the same Hugging Face revision', () => {
    expect(publishedListingOf(WEIGHTS_URL)).toEqual({
      listingUrl: LISTING_URL,
      path: 'vl_450m/xnnpack/lfm_2_5_vl_450m_xnnpack_8da4w.pte',
    });
  });

  it('is not looked for outside Hugging Face', () => {
    expect(publishedListingOf('https://example.com/model.pte')).toBeNull();
  });
});

describe('checking a downloaded model file against the published one', () => {
  it('passes a file whose size and sha256 match', async () => {
    putWeightsOnDisk();
    await expect(checkDownloadedModelFile(WEIGHTS_URL)).resolves.toBe('intact');
  });

  it('flags a file of the right size whose bytes differ, the shape that crashes Program::load', async () => {
    putWeightsOnDisk();
    hash.mockResolvedValue('0'.repeat(64));
    await expect(checkDownloadedModelFile(WEIGHTS_URL)).resolves.toBe(
      'damaged'
    );
  });

  it('flags a short file without reading all of it', async () => {
    putWeightsOnDisk(PUBLISHED_SIZE / 2);
    await expect(checkDownloadedModelFile(WEIGHTS_URL)).resolves.toBe(
      'damaged'
    );
    expect(hash).not.toHaveBeenCalled();
  });

  it('cannot tell offline, and never calls that damaged', async () => {
    putWeightsOnDisk();
    fetchMock.mockRejectedValue(new Error('offline'));
    await expect(checkDownloadedModelFile(WEIGHTS_URL)).resolves.toBe(
      'unknown'
    );
  });

  it('does not ask the network about a file that is not on the phone', async () => {
    await expect(checkDownloadedModelFile(WEIGHTS_URL)).resolves.toBe(
      'unknown'
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('a model load that never finished', () => {
  it('leaves the file to be checked when the app dies inside the native load', async () => {
    let unfinishedDuringLoad: string | null = null;
    mockLoad.mockImplementation(async () => {
      unfinishedDuringLoad = await AsyncStorage.getItem(
        'unfinished_model_load'
      );
      return engine;
    });

    await useLLMStore.getState().loadModel(model);

    expect(unfinishedDuringLoad).toBe(WEIGHTS_URL);
    expect(await AsyncStorage.getItem('unfinished_model_load')).toBeNull();
  });

  it('removes a damaged file instead of handing it to ExecuTorch again', async () => {
    putWeightsOnDisk();
    hash.mockResolvedValue('0'.repeat(64));
    await noteModelLoadStarting(WEIGHTS_URL);
    const discardDamagedModel = jest
      .spyOn(useModelStore.getState(), 'discardDamagedModel')
      .mockResolvedValue();

    await useLLMStore.getState().loadModel(model);

    expect(mockLoad).not.toHaveBeenCalled();
    expect(discardDamagedModel).toHaveBeenCalledWith(model);
    expect(useLLMStore.getState()).toMatchObject({
      isLoading: false,
      model: null,
    });
  });

  it('loads an intact file after checking it', async () => {
    putWeightsOnDisk();
    await noteModelLoadStarting(WEIGHTS_URL);

    await useLLMStore.getState().loadModel(model);

    expect(hash).toHaveBeenCalledTimes(1);
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });
});

describe('checking a model file before a load', () => {
  it('hashes a file that has no verification record, as left by versions before this check', async () => {
    putWeightsOnDisk();

    await expect(checkModelFileBeforeLoad(WEIGHTS_URL)).resolves.toBe('intact');
    expect(hash).toHaveBeenCalledTimes(1);
  });

  it('does not hash a recorded file that has not changed, when the last load finished', async () => {
    putWeightsOnDisk();
    await checkModelFileBeforeLoad(WEIGHTS_URL);

    await expect(checkModelFileBeforeLoad(WEIGHTS_URL)).resolves.toBe('intact');
    expect(hash).toHaveBeenCalledTimes(1);
  });

  it('hashes a recorded file again when its size or modification time changed', async () => {
    putWeightsOnDisk();
    await checkModelFileBeforeLoad(WEIGHTS_URL);

    putWeightsOnDisk(PUBLISHED_SIZE, DOWNLOADED_AT + 60_000);
    hash.mockResolvedValue('0'.repeat(64));
    await expect(checkModelFileBeforeLoad(WEIGHTS_URL)).resolves.toBe(
      'damaged'
    );
    expect(hash).toHaveBeenCalledTimes(2);
  });

  it('always hashes again after a load that never finished, even a recorded file that has not changed', async () => {
    putWeightsOnDisk();
    await checkModelFileBeforeLoad(WEIGHTS_URL);
    await noteModelLoadStarting(WEIGHTS_URL);

    await expect(checkModelFileBeforeLoad(WEIGHTS_URL)).resolves.toBe('intact');
    expect(hash).toHaveBeenCalledTimes(2);
  });

  it('always hashes again after a load ExecuTorch rejected, even a recorded file that has not changed', async () => {
    putWeightsOnDisk();
    await checkModelFileBeforeLoad(WEIGHTS_URL);

    await expect(checkModelFileAfterRejectedLoad(WEIGHTS_URL)).resolves.toBe(
      'intact'
    );
    expect(hash).toHaveBeenCalledTimes(2);
  });
});

describe('a model load that ExecuTorch rejects', () => {
  it('checks the file and removes it when it is damaged, instead of failing the same way forever', async () => {
    putWeightsOnDisk();
    hash.mockResolvedValue('0'.repeat(64));
    mockLoad.mockRejectedValue(new Error('Failed to load model: 35'));
    const discardDamagedModel = jest
      .spyOn(useModelStore.getState(), 'discardDamagedModel')
      .mockResolvedValue();

    await useLLMStore.getState().loadModel(model);

    expect(discardDamagedModel).toHaveBeenCalledWith(model);
    expect(Toast.show).not.toHaveBeenCalledWith(
      expect.objectContaining({
        text1: expect.stringContaining('could not be loaded'),
      })
    );
  });

  it('keeps the usual message when the file is intact', async () => {
    putWeightsOnDisk();
    mockLoad.mockRejectedValue(new Error('Failed to load model: 35'));
    const discardDamagedModel = jest.spyOn(
      useModelStore.getState(),
      'discardDamagedModel'
    );

    await useLLMStore.getState().loadModel(model);

    expect(discardDamagedModel).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: expect.stringContaining('could not be loaded'),
      })
    );
  });
});

describe('discarding a damaged model', () => {
  it('deletes the file, forgets the download and offers it again', async () => {
    const removeModelFiles = jest
      .spyOn(useModelStore.getState(), 'removeModelFiles')
      .mockResolvedValue();
    await noteModelLoadStarting(WEIGHTS_URL);

    await useModelStore.getState().discardDamagedModel(model);

    expect(ExpoResourceFetcher.deleteResources).toHaveBeenCalledWith(
      WEIGHTS_URL
    );
    expect(removeModelFiles).toHaveBeenCalledWith(model.id);
    expect(await AsyncStorage.getItem('unfinished_model_load')).toBeNull();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: expect.stringContaining('was damaged on this phone'),
        props: expect.objectContaining({ onRetry: expect.any(Function) }),
      })
    );
  });
});
