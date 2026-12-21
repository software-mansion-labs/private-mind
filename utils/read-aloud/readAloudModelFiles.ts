import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';
import {
  models,
  type ReverbDefaultVoiceName,
  type ReverbTtsModel,
} from 'react-native-executorch';
import { Platform } from 'react-native';
import { isPresetVoice } from './readAloudVoices';
import {
  CUSTOM_VOICE_KEY_PREFIX,
  FALLBACK_VOICE_CODEC_ENCODER_BYTES,
} from '../../constants/read-aloud';
import { File } from 'expo-file-system';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { cancelFetchingSources } from '../cancelFetching';
import { ensureStorageFor } from '../storageSpace';
import { toLocalPath } from '../localPath';
import { huggingFaceRepoUrl } from '../huggingFaceRepoUrl';
import { STT_MODEL_KINDS, whisperSources } from '../sttModelFiles';
import { READ_ALOUD_MODEL_DOWNLOAD_INCOMPLETE_MESSAGE } from '../../constants/copy/read-aloud';
import { gigabytesCopy, megabytesCopy } from '../../constants/copy/units';
import {
  voiceTranscriberFiles,
  voiceTranscriberSources,
} from './custom-voice/voiceTranscriberFiles';

const MEGABYTE = 1_000_000;
const GIGABYTE = 1_000 * MEGABYTE;
const SIZE_DECIMALS = 2;
const FALLBACK_UNKNOWN_BACKBONE_BYTES = 410 * MEGABYTE;
const FALLBACK_CODEC_DECODER_BYTES = 84 * MEGABYTE;
const FALLBACK_SMALL_FILES_BYTES = 2 * MEGABYTE;

const FALLBACK_BACKBONE_BYTES_BY_FILE: Record<string, number> = {
  'reverb_mlx_int8.pte': 352 * MEGABYTE,
  'reverb_mlx_fp16.pte': 612 * MEGABYTE,
  'reverb_mlx_int4.pte': 232 * MEGABYTE,
  'reverb_vulkan_int4.pte': 233 * MEGABYTE,
  'reverb_xnnpack_8da8w.pte': 326 * MEGABYTE,
};

const remoteModel = (): ReverbTtsModel<ReverbDefaultVoiceName> => {
  const reverb = models.textToSpeech.REVERB;
  if (Platform.OS !== 'android') return reverb.DEFAULT;
  return reverb.XNNPACK_8DA8W ?? reverb.DEFAULT;
};

export const readAloudModelPageUrl = (): string | undefined =>
  huggingFaceRepoUrl(models.textToSpeech.REVERB.DEFAULT.tokenizerPath);

const lastSegment = (source: string): string =>
  source.split('?')[0]!.split('/').pop() ?? source;

export const fileNameOnDisk = (source: string): string =>
  source.replace(/^https?:\/\//, '').replace(/[^a-zA-Z0-9._-]/g, '_');

interface SourceSize {
  source: string;
  bytes: number;
}

const isPresentSource = (source: string | undefined): source is string =>
  typeof source === 'string' && source.length > 0;

const voiceEncoderSource = (modelPaths: {
  codecEncoder?: string;
}): string | undefined => {
  const cpuEncoder =
    models.textToSpeech.REVERB.XNNPACK_8DA8W?.modelPaths.codecEncoder;
  if (Platform.OS === 'ios' && cpuEncoder) return cpuEncoder;
  return modelPaths.codecEncoder;
};

const sourceSizes = (voice: string, withEncoder: boolean): SourceSize[] => {
  const { modelPaths, tokenizerPath, voices } = remoteModel();
  const sizes: SourceSize[] = [
    {
      source: modelPaths.backbone,
      bytes:
        FALLBACK_BACKBONE_BYTES_BY_FILE[lastSegment(modelPaths.backbone)] ??
        FALLBACK_UNKNOWN_BACKBONE_BYTES,
    },
    { source: modelPaths.codecDecoder, bytes: FALLBACK_CODEC_DECODER_BYTES },
    { source: tokenizerPath, bytes: FALLBACK_SMALL_FILES_BYTES },
  ];
  if (isPresetVoice(voice)) sizes.push({ source: voices![voice], bytes: 0 });
  const encoder = voiceEncoderSource(modelPaths);
  if (withEncoder && isPresentSource(encoder)) {
    sizes.push({
      source: encoder,
      bytes: FALLBACK_VOICE_CODEC_ENCODER_BYTES,
    });
  }
  if (withEncoder) sizes.push(...voiceTranscriberFiles());
  return sizes;
};

export const readAloudSources = (
  voice: string,
  withEncoder = false
): string[] => sourceSizes(voice, withEncoder).map(({ source }) => source);

const otherPresetVoiceSources = (voice: string): string[] =>
  Object.entries(remoteModel().voices ?? {})
    .filter(([name]) => name !== voice)
    .map(([, source]) => source);

const sourcesFetchedWith = (voice: string, withEncoder: boolean): string[] => [
  ...readAloudSources(voice, withEncoder),
  ...otherPresetVoiceSources(voice),
];

const totalBytes = (sizes: SourceSize[]): number =>
  sizes.reduce((total, { bytes }) => total + bytes, 0);

export const readAloudDownloadBytes = (withEncoder = false): number =>
  totalBytes(sourceSizes('custom:', withEncoder));

const withRemoteBytes = (sizes: SourceSize[]): Promise<SourceSize[]> =>
  Promise.all(
    sizes.map(async ({ source, bytes }) => {
      try {
        const remote = await ExpoResourceFetcher.getFilesTotalSize(source);
        return { source, bytes: remote || bytes };
      } catch {
        return { source, bytes };
      }
    })
  );

export const remoteReadAloudBytes = async (
  withEncoder = false
): Promise<number> =>
  totalBytes(await withRemoteBytes(sourceSizes('custom:', withEncoder)));

export const missingReadAloudBytes = async (
  voice: string,
  withEncoder = false
): Promise<number> => {
  const sizes = sourceSizes(voice, withEncoder);
  try {
    const files = await ExpoResourceFetcher.listDownloadedFiles();
    const missing = sizes.filter(
      ({ source }) =>
        !files.some((file) => file.endsWith(fileNameOnDisk(source)))
    );
    return totalBytes(await withRemoteBytes(missing));
  } catch {
    return totalBytes(await withRemoteBytes(sizes));
  }
};

export const isReadAloudDownloaded = async (
  voice: string,
  withEncoder = false
): Promise<boolean> => {
  try {
    const files = await ExpoResourceFetcher.listDownloadedFiles();
    return readAloudSources(voice, withEncoder).every((source) =>
      files.some((file) => file.endsWith(fileNameOnDisk(source)))
    );
  } catch {
    return false;
  }
};

export const isReadAloudModelDownloaded = (): Promise<boolean> =>
  isReadAloudDownloaded(CUSTOM_VOICE_KEY_PREFIX);

export const localReadAloudModel = async (
  voice: string,
  onProgress: (progress: number) => void,
  withEncoder = false
): Promise<ReverbTtsModel<ReverbDefaultVoiceName>> => {
  const missingBytes = await missingReadAloudBytes(voice, withEncoder);
  if (missingBytes > 0) ensureStorageFor(missingBytes);
  const sources = readAloudSources(voice, withEncoder);
  const fetched = sourcesFetchedWith(voice, withEncoder);
  const paths = await ResourceFetcher.fetch(onProgress, ...fetched);
  if (!paths || paths.length < fetched.length) {
    throw new Error(READ_ALOUD_MODEL_DOWNLOAD_INCOMPLETE_MESSAGE);
  }
  const local = paths.map(toLocalPath);
  const [backbone, codecDecoder, tokenizerPath] = local;
  const voicePath = isPresetVoice(voice) ? local[3] : undefined;
  const encoderSource = voiceEncoderSource(remoteModel().modelPaths);
  const codecEncoder =
    withEncoder && isPresentSource(encoderSource)
      ? local[sources.indexOf(encoderSource)]
      : undefined;
  const model: ReverbTtsModel<ReverbDefaultVoiceName> = {
    name: 'reverb',
    modelPaths: {
      backbone: backbone!,
      codecDecoder: codecDecoder!,
      ...(codecEncoder && { codecEncoder }),
    },
    tokenizerPath: tokenizerPath!,
  };
  if (!voicePath) return model;
  return {
    ...model,
    voices: { [voice]: voicePath } as Record<ReverbDefaultVoiceName, string>,
  };
};

export const cancelReadAloudFetch = (
  voice: string,
  isStillFetching: () => boolean,
  withEncoder = false
) =>
  cancelFetchingSources(
    sourcesFetchedWith(voice, withEncoder),
    isStillFetching
  );

const everyDownloadedModel = (): ReverbTtsModel<ReverbDefaultVoiceName>[] => {
  const reverb = models.textToSpeech.REVERB;
  if (Platform.OS !== 'android') return [reverb.DEFAULT];
  return [reverb.DEFAULT, reverb.VULKAN_INT4, reverb.XNNPACK_8DA8W].filter(
    Boolean
  );
};

const transcriberFilesOfItsOwn = (): string[] => {
  const dictationFiles = STT_MODEL_KINDS.flatMap(whisperSources);
  return voiceTranscriberSources().filter(
    (source) => !dictationFiles.includes(source)
  );
};

export const allReadAloudSources = (): string[] => [
  ...new Set([
    ...everyDownloadedModel().flatMap(({ modelPaths, tokenizerPath, voices }) =>
      [
        modelPaths.backbone,
        modelPaths.codecDecoder,
        modelPaths.codecEncoder,
        voiceEncoderSource(modelPaths),
        tokenizerPath,
        ...Object.values(voices ?? {}),
      ].filter(isPresentSource)
    ),
    ...transcriberFilesOfItsOwn(),
  ]),
];

export const readAloudDiskBytes = async (): Promise<number> => {
  try {
    const names = allReadAloudSources().map(fileNameOnDisk);
    const files = await ExpoResourceFetcher.listDownloadedFiles();
    return files
      .filter((file) => names.some((name) => file.endsWith(name)))
      .reduce((total, file) => total + (new File(file).size ?? 0), 0);
  } catch {
    return 0;
  }
};

export const removeReadAloudFiles = (): Promise<void> =>
  ExpoResourceFetcher.deleteResources(...allReadAloudSources());

export const formatReadAloudSize = (bytes: number): string =>
  bytes >= GIGABYTE
    ? gigabytesCopy((bytes / GIGABYTE).toFixed(SIZE_DECIMALS))
    : megabytesCopy(String(Math.round(bytes / MEGABYTE)));
