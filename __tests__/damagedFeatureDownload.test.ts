import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import {
  existingFiles,
  fileModificationTimes,
  fileSizes,
} from '../__mocks__/expo-file-system';
import { LFM_2_5_EMBEDDING_SOURCES } from '../constants/embedding-model';
import {
  DamagedDownloadError,
  fetchRefetchingDamaged,
} from '../utils/damagedDownload';
import { downloadedCopyUri } from '../utils/downloadedCopy';
import * as modelFileIntegrity from '../utils/modelFileIntegrity';
import { fetchEmbeddingModelFiles } from '../utils/embeddingModel';
import {
  downloadedFilenameOf,
  fetchWhisperFiles,
  localWhisperModel,
  whisperModel,
  whisperSources,
} from '../utils/sttModelFiles';

jest.mock('../utils/storageSpace', () => ({
  ensureStorageFor: jest.fn(),
}));

const WEIGHTS_URL =
  'https://huggingface.co/software-mansion/feature/resolve/main/xnnpack/weights.pte';
const PUBLISHED_SIZE = 230_000_000;
const PUBLISHED_SHA256 = 'a'.repeat(64);
const DAMAGED_SHA256 = 'b'.repeat(64);

const hash = ReactNativeBlobUtil.fs.hash as jest.Mock;
const fetchFromFetcher = ResourceFetcher.fetch as jest.Mock;
const deleteResources = ExpoResourceFetcher.deleteResources as jest.Mock;
const listDownloadedFiles =
  ExpoResourceFetcher.listDownloadedFiles as jest.Mock;

const publishWeights = (path: string) => {
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => [
      { path, lfs: { oid: PUBLISHED_SHA256, size: PUBLISHED_SIZE } },
    ],
  })) as unknown as typeof fetch;
};

const putOnDisk = (url: string) => {
  const uri = downloadedCopyUri(url);
  existingFiles.add(uri);
  fileSizes.set(uri, PUBLISHED_SIZE);
  fileModificationTimes.set(uri, Date.now());
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  existingFiles.clear();
  fileSizes.clear();
  fileModificationTimes.clear();
  hash.mockResolvedValue(PUBLISHED_SHA256);
  deleteResources.mockImplementation(async (...sources: string[]) =>
    sources.forEach((source) => existingFiles.delete(downloadedCopyUri(source)))
  );
  listDownloadedFiles.mockResolvedValue([]);
  publishWeights('xnnpack/weights.pte');
});

describe('fetchRefetchingDamaged', () => {
  const downloadWeights = jest.fn(async () => {
    putOnDisk(WEIGHTS_URL);
    return ['/rne/weights.pte'];
  });

  it('fetches once and keeps an intact file', async () => {
    await expect(
      fetchRefetchingDamaged(downloadWeights, WEIGHTS_URL)
    ).resolves.toEqual(['/rne/weights.pte']);

    expect(downloadWeights).toHaveBeenCalledTimes(1);
    expect(deleteResources).not.toHaveBeenCalled();
  });

  it('removes a damaged file and fetches it once more', async () => {
    hash.mockResolvedValueOnce(DAMAGED_SHA256);

    await expect(
      fetchRefetchingDamaged(downloadWeights, WEIGHTS_URL)
    ).resolves.toEqual(['/rne/weights.pte']);

    expect(downloadWeights).toHaveBeenCalledTimes(2);
    expect(deleteResources).toHaveBeenCalledTimes(1);
    expect(deleteResources).toHaveBeenCalledWith(WEIGHTS_URL);
  });

  it('gives up after the second damaged copy, removes it and says the download was damaged', async () => {
    hash.mockResolvedValue(DAMAGED_SHA256);

    await expect(
      fetchRefetchingDamaged(downloadWeights, WEIGHTS_URL)
    ).rejects.toBeInstanceOf(DamagedDownloadError);

    expect(downloadWeights).toHaveBeenCalledTimes(2);
    expect(deleteResources).toHaveBeenCalledTimes(2);
    expect(existingFiles.has(downloadedCopyUri(WEIGHTS_URL))).toBe(false);
  });

  it('checks nothing when the fetch was cancelled', async () => {
    const cancelled = jest.fn(async () => null);

    await expect(fetchRefetchingDamaged(cancelled, WEIGHTS_URL)).resolves.toBe(
      null
    );

    expect(hash).not.toHaveBeenCalled();
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  it('stops without an error when the second fetch is cancelled', async () => {
    hash.mockResolvedValueOnce(DAMAGED_SHA256);
    const cancelledSecondTime = jest
      .fn()
      .mockImplementationOnce(downloadWeights)
      .mockResolvedValueOnce(null);

    await expect(
      fetchRefetchingDamaged(cancelledSecondTime, WEIGHTS_URL)
    ).resolves.toBe(null);

    expect(cancelledSecondTime).toHaveBeenCalledTimes(2);
  });
});

describe('the document search model', () => {
  const modelSource = LFM_2_5_EMBEDDING_SOURCES.modelSource!;

  beforeEach(() => {
    publishWeights('xnnpack/lfm_2_5_embedding_350m_xnnpack_8da4w.pte');
    fetchFromFetcher.mockImplementation(async () => {
      putOnDisk(modelSource);
      return ['/rne/embedding.pte', '/rne/tokenizer.json'];
    });
  });

  it('is fetched again when its fresh download arrives damaged', async () => {
    hash.mockResolvedValueOnce(DAMAGED_SHA256);

    await expect(fetchEmbeddingModelFiles(() => {})).resolves.toBe(true);

    expect(fetchFromFetcher).toHaveBeenCalledTimes(2);
    expect(deleteResources).toHaveBeenCalledWith(modelSource);
  });

  it('is not hashed again when it was already on the phone', async () => {
    listDownloadedFiles.mockResolvedValue([
      'file:///rne/lfm_2_5_embedding_350m_xnnpack_8da4w.pte',
    ]);

    await expect(fetchEmbeddingModelFiles(() => {})).resolves.toBe(true);

    expect(hash).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('the dictation model', () => {
  const modelSource = whisperModel('english').modelPath as string;
  let checkFile: jest.SpyInstance;

  beforeEach(() => {
    checkFile = jest
      .spyOn(modelFileIntegrity, 'checkDownloadedModelFile')
      .mockResolvedValue('intact');
    fetchFromFetcher.mockResolvedValue([
      '/rne/whisper.pte',
      '/rne/tokenizer.json',
      '/rne/vad.pte',
    ]);
  });

  afterEach(() => checkFile.mockRestore());

  it('is fetched again before loading when its fresh download arrives damaged', async () => {
    checkFile.mockResolvedValueOnce('damaged');

    const model = await localWhisperModel('english', () => {});

    expect(model.modelPath).toBe('/rne/whisper.pte');
    expect(checkFile).toHaveBeenCalledWith(modelSource);
    expect(fetchFromFetcher).toHaveBeenCalledTimes(2);
    expect(deleteResources).toHaveBeenCalledWith(modelSource);
  });

  it('is fetched again when downloaded ahead of time and the copy arrives damaged', async () => {
    checkFile.mockResolvedValueOnce('damaged');

    await expect(fetchWhisperFiles('english', () => {})).resolves.toBe(true);

    expect(fetchFromFetcher).toHaveBeenCalledTimes(2);
  });

  it('fails the load when the copy is damaged twice', async () => {
    checkFile.mockResolvedValue('damaged');

    await expect(localWhisperModel('english', () => {})).rejects.toBeInstanceOf(
      DamagedDownloadError
    );
    expect(fetchFromFetcher).toHaveBeenCalledTimes(2);
  });

  it('is not checked when it was already on the phone', async () => {
    listDownloadedFiles.mockResolvedValue(
      whisperSources('english').map(
        (source) => `file:///rne/${downloadedFilenameOf(source)}`
      )
    );

    await localWhisperModel('english', () => {});

    expect(checkFile).not.toHaveBeenCalled();
    expect(fetchFromFetcher).toHaveBeenCalledTimes(1);
  });

  it('refetches the damaged multilingual weights and leaves the English ones alone', async () => {
    const multilingualSource = whisperModel('multilingual').modelPath as string;
    listDownloadedFiles.mockResolvedValue(
      whisperSources('english').map(
        (source) => `file:///rne/${downloadedFilenameOf(source)}`
      )
    );
    checkFile.mockResolvedValueOnce('damaged');

    await localWhisperModel('multilingual', () => {});

    expect(checkFile).toHaveBeenCalledWith(multilingualSource);
    expect(deleteResources).toHaveBeenCalledTimes(1);
    expect(deleteResources).toHaveBeenCalledWith(multilingualSource);
    expect(fetchFromFetcher).toHaveBeenCalledTimes(2);
  });
});
