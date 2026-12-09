import { Platform } from 'react-native';
import { models, type WhisperSttModel } from 'react-native-executorch';
import { cancelFetchingSources } from './cancelFetching';
import { fetchRefetchingDamaged } from './damagedDownload';
import { ensureStorageFor } from './storageSpace';
import { toLocalPath } from './localPath';
import { ModelFileFetcher, sourceUrl } from './modelFileFetcher';

const WHISPER_TINY_EN_COREML_BYTES = 76_477_024;
const WHISPER_TINY_EN_XNNPACK_BYTES = 183_194_496;
const WHISPER_TINY_EN_TOKENIZER_BYTES = 2_405_679;
export const FSMN_VAD_BYTES = 1_827_808;

export const WHISPER_DOWNLOAD_SIZE_BYTES =
  (Platform.OS === 'ios'
    ? WHISPER_TINY_EN_COREML_BYTES
    : WHISPER_TINY_EN_XNNPACK_BYTES) +
  WHISPER_TINY_EN_TOKENIZER_BYTES +
  FSMN_VAD_BYTES;

const tinyEnglishWhisper = () => models.speechToText.WHISPER.EN.TINY;

export const whisperModel = (): WhisperSttModel<'en'> =>
  Platform.OS === 'ios'
    ? tinyEnglishWhisper().COREML_FP16
    : tinyEnglishWhisper().XNNPACK_INT8;

export const whisperSources = (): string[] => {
  const model = whisperModel();
  return [model.modelPath, model.tokenizerPath, model.vadModel.modelPath].map(
    sourceUrl
  );
};

const filenameOf = (source: string): string =>
  source.split('?')[0].split('/').pop() ?? source;

export const isWhisperDownloaded = async (): Promise<boolean> => {
  const filenames = whisperSources().map(filenameOf);
  try {
    const files = await ModelFileFetcher.listDownloadedFiles();
    return filenames.every((name) => files.some((file) => file.endsWith(name)));
  } catch {
    return false;
  }
};

const fetchIntactWhisperFiles = async (
  onProgress: (progress: number) => void
) => {
  const fetchFiles = () =>
    ModelFileFetcher.fetch(onProgress, ...whisperSources());
  if (await isWhisperDownloaded()) return fetchFiles();
  return fetchRefetchingDamaged(
    fetchFiles,
    sourceUrl(whisperModel().modelPath)
  );
};

export const fetchWhisperFiles = async (
  onProgress: (progress: number) => void
): Promise<boolean> => {
  if (!(await isWhisperDownloaded())) {
    ensureStorageFor(WHISPER_DOWNLOAD_SIZE_BYTES);
  }
  const paths = await fetchIntactWhisperFiles(onProgress);
  return paths !== null;
};

export const localWhisperModel = async (
  onProgress: (progress: number) => void
): Promise<WhisperSttModel<'en'>> => {
  const model = whisperModel();
  const paths = await fetchIntactWhisperFiles(onProgress);
  if (!paths || paths.length < 3) {
    throw new Error('The dictation model download did not finish.');
  }
  const [modelPath, tokenizerPath, vadPath] = paths.map(toLocalPath);
  return {
    ...model,
    modelPath,
    tokenizerPath,
    vadModel: { ...model.vadModel, modelPath: vadPath },
  };
};

export const cancelWhisperFetch = (isStillFetching: () => boolean) =>
  cancelFetchingSources(whisperSources(), isStillFetching);
