import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';
import {
  models,
  type ReverbDefaultVoiceName,
  type ReverbTtsModel,
} from 'react-native-executorch';
import { Platform } from 'react-native';
import { isPresetVoice } from './readAloudVoices';
import {
  VOICE_CODEC_ENCODER_BYTES,
  type ReadAloudEngine,
} from '../constants/read-aloud';
import { currentEffectiveReadAloud } from './readAloudEffective';
import { File } from 'expo-file-system';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { cancelFetchingSources } from './cancelFetching';
import { ensureStorageFor } from './storageSpace';
import { toLocalPath } from './localPath';
import { huggingFaceRepoUrl } from './huggingFaceRepoUrl';
import { whisperSources } from './sttModelFiles';
import {
  voiceTranscriberFiles,
  voiceTranscriberSources,
} from './voiceTranscriberFiles';

const MEGABYTE = 1_000_000;
const GIGABYTE = 1_000 * MEGABYTE;
const SIZE_DECIMALS = 2;
const UNKNOWN_BACKBONE_BYTES = 410 * MEGABYTE;
const CODEC_DECODER_BYTES = 84 * MEGABYTE;
const SMALL_FILES_BYTES = 2 * MEGABYTE;

const BACKBONE_BYTES_BY_FILE: Record<string, number> = {
  'reverb_mlx_int8.pte': 352 * MEGABYTE,
  'reverb_mlx_fp16.pte': 612 * MEGABYTE,
  'reverb_mlx_int4.pte': 232 * MEGABYTE,
  'reverb_vulkan_int4.pte': 233 * MEGABYTE,
  'reverb_xnnpack_8da8w.pte': 326 * MEGABYTE,
};

const remoteModel = (
  engine: ReadAloudEngine = currentEffectiveReadAloud().engine
): ReverbTtsModel<ReverbDefaultVoiceName> => {
  const reverb = models.textToSpeech.REVERB;
  if (Platform.OS !== 'android') return reverb.DEFAULT;
  if (engine === 'cpu') return reverb.XNNPACK_8DA8W ?? reverb.DEFAULT;
  if (engine === 'gpu') return reverb.VULKAN_INT4 ?? reverb.DEFAULT;
  return reverb.DEFAULT;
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

const voiceEncoderSource = (modelPaths: { codecEncoder?: string }): string => {
  const cpuEncoder =
    models.textToSpeech.REVERB.XNNPACK_8DA8W?.modelPaths.codecEncoder;
  if (Platform.OS === 'ios' && cpuEncoder) return cpuEncoder;
  return modelPaths.codecEncoder!;
};

const sourceSizes = (
  voice: string,
  withEncoder: boolean,
  engine?: ReadAloudEngine
): SourceSize[] => {
  const { modelPaths, tokenizerPath, voices } = remoteModel(engine);
  const sizes: SourceSize[] = [
    {
      source: modelPaths.backbone,
      bytes:
        BACKBONE_BYTES_BY_FILE[lastSegment(modelPaths.backbone)] ??
        UNKNOWN_BACKBONE_BYTES,
    },
    { source: modelPaths.codecDecoder, bytes: CODEC_DECODER_BYTES },
    { source: tokenizerPath, bytes: SMALL_FILES_BYTES },
  ];
  if (isPresetVoice(voice)) sizes.push({ source: voices![voice], bytes: 0 });
  if (withEncoder) {
    sizes.push(
      {
        source: voiceEncoderSource(modelPaths),
        bytes: VOICE_CODEC_ENCODER_BYTES,
      },
      ...voiceTranscriberFiles()
    );
  }
  return sizes;
};

export const readAloudSources = (
  voice: string,
  withEncoder = false,
  engine?: ReadAloudEngine
): string[] =>
  sourceSizes(voice, withEncoder, engine).map(({ source }) => source);

const totalBytes = (sizes: SourceSize[]): number =>
  sizes.reduce((total, { bytes }) => total + bytes, 0);

export const readAloudDownloadBytes = (
  withEncoder = false,
  engine?: ReadAloudEngine
): number => totalBytes(sourceSizes('custom:', withEncoder, engine));

export const missingReadAloudBytes = async (
  voice: string,
  withEncoder = false,
  engine?: ReadAloudEngine
): Promise<number> => {
  const sizes = sourceSizes(voice, withEncoder, engine);
  try {
    const files = await ExpoResourceFetcher.listDownloadedFiles();
    return totalBytes(
      sizes.filter(
        ({ source }) =>
          !files.some((file) => file.endsWith(fileNameOnDisk(source)))
      )
    );
  } catch {
    return totalBytes(sizes);
  }
};

export const isReadAloudDownloaded = async (
  voice: string,
  withEncoder = false,
  engine?: ReadAloudEngine
): Promise<boolean> => {
  try {
    const files = await ExpoResourceFetcher.listDownloadedFiles();
    return readAloudSources(voice, withEncoder, engine).every((source) =>
      files.some((file) => file.endsWith(fileNameOnDisk(source)))
    );
  } catch {
    return false;
  }
};

export const localReadAloudModel = async (
  voice: string,
  onProgress: (progress: number) => void,
  withEncoder = false,
  engine?: ReadAloudEngine
): Promise<ReverbTtsModel<ReverbDefaultVoiceName>> => {
  const missingBytes = await missingReadAloudBytes(voice, withEncoder, engine);
  if (missingBytes > 0) ensureStorageFor(missingBytes);
  const sources = readAloudSources(voice, withEncoder, engine);
  const paths = await ResourceFetcher.fetch(onProgress, ...sources);
  if (!paths || paths.length < sources.length) {
    throw new Error('The read-aloud model download did not finish.');
  }
  const local = paths.map(toLocalPath);
  const [backbone, codecDecoder, tokenizerPath] = local;
  const voicePath = isPresetVoice(voice) ? local[3] : undefined;
  const encoderIndex = sources.indexOf(
    voiceEncoderSource(remoteModel(engine).modelPaths)
  );
  const codecEncoder = withEncoder ? local[encoderIndex] : undefined;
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
  withEncoder = false,
  engine?: ReadAloudEngine
) =>
  cancelFetchingSources(
    readAloudSources(voice, withEncoder, engine),
    isStillFetching
  );

const everyEngineModel = (): ReverbTtsModel<ReverbDefaultVoiceName>[] => {
  const reverb = models.textToSpeech.REVERB;
  if (Platform.OS !== 'android') return [reverb.DEFAULT];
  return [reverb.DEFAULT, reverb.VULKAN_INT4, reverb.XNNPACK_8DA8W].filter(
    Boolean
  );
};

const transcriberFilesOfItsOwn = (): string[] => {
  const dictationFiles = whisperSources();
  return voiceTranscriberSources().filter(
    (source) => !dictationFiles.includes(source)
  );
};

export const allReadAloudSources = (): string[] => [
  ...new Set([
    ...everyEngineModel().flatMap(({ modelPaths, tokenizerPath, voices }) => [
      modelPaths.backbone,
      modelPaths.codecDecoder,
      modelPaths.codecEncoder!,
      voiceEncoderSource(modelPaths),
      tokenizerPath,
      ...Object.values(voices ?? {}),
    ]),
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
    ? `${(bytes / GIGABYTE).toFixed(SIZE_DECIMALS)} GB`
    : `${Math.round(bytes / MEGABYTE)} MB`;
