import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import {
  LFM_2_5_EMBEDDING_DOWNLOAD_SIZE_BYTES,
  LFM_2_5_EMBEDDING_MODEL_FILE,
  LFM_2_5_EMBEDDING_SOURCES,
} from '../constants/embedding-model';
import { cancelFetchingSources } from './cancelFetching';
import { fetchRefetchingDamaged } from './damagedDownload';
import { ensureStorageFor } from './storageSpace';

export const isEmbeddingModelDownloaded = async (): Promise<boolean> => {
  try {
    const files = await ExpoResourceFetcher.listDownloadedFiles();
    return files.some((file) => file.endsWith(LFM_2_5_EMBEDDING_MODEL_FILE));
  } catch (error) {
    console.warn('Failed to check embedding model download status', error);
    return false;
  }
};

export const embeddingModelDownloadSizeLabel = (): string => {
  const megabytes = LFM_2_5_EMBEDDING_DOWNLOAD_SIZE_BYTES / (1024 * 1024);
  return `${Math.round(megabytes)} MB`;
};

export const fetchEmbeddingModelFiles = async (
  onProgress: (progress: number) => void
): Promise<boolean> => {
  const fetchFiles = () =>
    ResourceFetcher.fetch(
      onProgress,
      LFM_2_5_EMBEDDING_SOURCES.modelSource!,
      LFM_2_5_EMBEDDING_SOURCES.tokenizerSource!
    );
  if (await isEmbeddingModelDownloaded()) {
    return (await fetchFiles()) !== null;
  }
  ensureStorageFor(LFM_2_5_EMBEDDING_DOWNLOAD_SIZE_BYTES);
  const paths = await fetchRefetchingDamaged(
    fetchFiles,
    LFM_2_5_EMBEDDING_SOURCES.modelSource!
  );
  return paths !== null;
};

export const cancelEmbeddingModelFetch = (isStillFetching: () => boolean) =>
  cancelFetchingSources(
    [
      LFM_2_5_EMBEDDING_SOURCES.modelSource!,
      LFM_2_5_EMBEDDING_SOURCES.tokenizerSource!,
    ],
    isStillFetching
  );
