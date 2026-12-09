import { Paths } from 'expo-file-system';
import { download, getResourceCachePath } from 'react-native-executorch';
import { firstScreenAlreadyDrawn } from './splashState';

type BlobUtil = typeof import('react-native-blob-util').default;

const blobUtilLoadedOnUse = (): BlobUtil =>
  require('react-native-blob-util').default;

export enum ModelFileFetchErrorCode {
  NotActive = 'NOT_ACTIVE',
  InProgress = 'IN_PROGRESS',
  AlreadyPaused = 'ALREADY_PAUSED',
  AlreadyOngoing = 'ALREADY_ONGOING',
  Interrupted = 'INTERRUPTED',
}

export class ModelFileFetchError extends Error {
  readonly code: ModelFileFetchErrorCode;

  constructor(code: ModelFileFetchErrorCode, message?: string) {
    super(message ?? `ModelFileFetchError ${code}`);
    this.name = 'ModelFileFetchError';
    this.code = code;
  }
}

type FetchState = 'ongoing' | 'paused' | 'cancelled';

interface ActiveFetch {
  sources: string[];
  state: FetchState;
  onProgress: (progress: number) => void;
  controller: AbortController;
  transfer: Promise<void>;
  resolve: (paths: string[]) => void;
  reject: (error: unknown) => void;
}

const FILE_SCHEME = 'file://';
const UNFINISHED_SUFFIXES = ['.partial', '.chunk'];
const SIZE_LOOKUP_TIMEOUT_MS = 15_000;

const active = new Map<string, ActiveFetch>();

const isRemote = (source: string) => /^https?:\/\//.test(source);

export const sourceUrl = (source: unknown): string => {
  if (typeof source !== 'string') {
    throw new Error('A model file source must be a URL or a file path.');
  }
  return source;
};

const withoutScheme = (uri: string) =>
  uri.startsWith(FILE_SCHEME) ? uri.slice(FILE_SCHEME.length) : uri;

const directoryOf = (path: string) => path.slice(0, path.lastIndexOf('/'));

export const modelFilesDirectory = () =>
  directoryOf(getResourceCachePath('https://huggingface.co/model.pte'));

export const preRne1DownloadsDirectory = () =>
  `${withoutScheme(Paths.document.uri).replace(/\/$/, '')}/react-native-executorch`;

export const preRne1FileName = (url: string) =>
  url
    .replace(/^https?:\/\//, '')
    .split('#')[0]
    .replace(/[^a-zA-Z0-9._-]/g, '_');

const REVERB = 'https://huggingface.co/software-mansion/Reverb-TTS/resolve';

const SAME_FILE_DOWNLOADED_BEFORE_RNE_1: Record<string, string> = {
  [`${REVERB}/v0.11.1/model/executorch/xnnpack/int8a8/reverb_xnnpack_8da8w.pte`]: `${REVERB}/v1.0.0/model/executorch/xnnpack/int8a8/reverb_xnnpack_8da8w.pte`,
  [`${REVERB}/v0.11.1/model/tokenizer.json`]: `${REVERB}/v1.0.0/model/tokenizer.json`,
};

const preRne1Path = (url: string) =>
  `${preRne1DownloadsDirectory()}/${preRne1FileName(url)}`;

const preRne1PathsOf = (url: string) =>
  [url, SAME_FILE_DOWNLOADED_BEFORE_RNE_1[url]]
    .filter((candidate): candidate is string => !!candidate)
    .map(preRne1Path);

const exists = (path: string) =>
  blobUtilLoadedOnUse()
    .fs.exists(path)
    .catch(() => false);

export const downloadedPathOf = async (
  source: string
): Promise<string | null> => {
  if (!isRemote(source)) return withoutScheme(source);
  await firstScreenAlreadyDrawn();
  const current = getResourceCachePath(source);
  if (await exists(current)) return current;
  for (const legacy of preRne1PathsOf(source)) {
    if (await exists(legacy)) return legacy;
  }
  return null;
};

const unlinkQuietly = (path: string) =>
  blobUtilLoadedOnUse()
    .fs.unlink(path)
    .catch(() => {});

const releaseSources = (entry: ActiveFetch) => {
  for (const source of entry.sources) {
    if (active.get(source) === entry) active.delete(source);
  }
};

const startTransfer = (entry: ActiveFetch) => {
  const controller = new AbortController();
  entry.controller = controller;
  entry.transfer = download(entry.sources, {
    onProgress: entry.onProgress,
    signal: controller.signal,
  }).then(
    (paths) => {
      if (entry.controller !== controller || entry.state === 'cancelled') {
        return;
      }
      releaseSources(entry);
      entry.resolve(paths);
    },
    (error) => {
      if (entry.controller !== controller || controller.signal.aborted) return;
      releaseSources(entry);
      entry.reject(error);
    }
  );
};

const findActive = (sources: string[]): ActiveFetch => {
  for (const source of sources) {
    const entry = active.get(source);
    if (entry) return entry;
  }
  throw new ModelFileFetchError(
    ModelFileFetchErrorCode.NotActive,
    'None of the given sources is downloading.'
  );
};

const resolveAlreadyDownloaded = async (sources: string[]) => {
  const paths = await Promise.all(sources.map(downloadedPathOf));
  return paths.every((path): path is string => path !== null) ? paths : null;
};

const fetch = async (
  onProgress: (progress: number) => void = () => {},
  ...sources: string[]
): Promise<string[]> => {
  if (sources.length === 0) {
    throw new Error('No model files to fetch.');
  }
  if (sources.some((source) => active.has(source))) {
    throw new ModelFileFetchError(
      ModelFileFetchErrorCode.InProgress,
      'This file is already downloading.'
    );
  }

  const downloaded = await resolveAlreadyDownloaded(sources);
  if (downloaded) {
    onProgress(1);
    return downloaded;
  }

  return new Promise<string[]>((resolve, reject) => {
    const entry: ActiveFetch = {
      sources,
      state: 'ongoing',
      onProgress,
      controller: new AbortController(),
      transfer: Promise.resolve(),
      resolve,
      reject,
    };
    for (const source of sources) active.set(source, entry);
    startTransfer(entry);
  });
};

const pauseFetching = async (...sources: string[]) => {
  const entry = findActive(sources);
  if (entry.state === 'paused') {
    throw new ModelFileFetchError(
      ModelFileFetchErrorCode.AlreadyPaused,
      'This download is already paused.'
    );
  }
  entry.state = 'paused';
  entry.controller.abort();
  await entry.transfer;
};

const resumeFetching = async (...sources: string[]) => {
  const entry = findActive(sources);
  if (entry.state === 'ongoing') {
    throw new ModelFileFetchError(
      ModelFileFetchErrorCode.AlreadyOngoing,
      'This download is already running.'
    );
  }
  entry.state = 'ongoing';
  startTransfer(entry);
};

const deleteUnfinished = (sources: string[]) =>
  Promise.all(
    sources.filter(isRemote).flatMap((source) => {
      const path = getResourceCachePath(source);
      return UNFINISHED_SUFFIXES.map((suffix) => unlinkQuietly(path + suffix));
    })
  );

const cancelFetching = async (...sources: string[]) => {
  const entry = findActive(sources);
  entry.state = 'cancelled';
  entry.controller.abort();
  await entry.transfer;
  releaseSources(entry);
  await deleteUnfinished(entry.sources);
  entry.reject(
    new ModelFileFetchError(
      ModelFileFetchErrorCode.Interrupted,
      'Download was canceled.'
    )
  );
};

const isFinishedFile = (name: string) =>
  !name.startsWith('.') &&
  !UNFINISHED_SUFFIXES.some((suffix) => name.endsWith(suffix));

const listDirectory = async (directory: string): Promise<string[]> => {
  if (!(await exists(directory))) return [];
  const names = await blobUtilLoadedOnUse().fs.ls(directory);
  return names
    .filter(isFinishedFile)
    .map((name) => `${FILE_SCHEME}${directory}/${name}`);
};

const listDownloadedFiles = async (): Promise<string[]> => {
  await firstScreenAlreadyDrawn();
  const current = modelFilesDirectory();
  const legacy = preRne1DownloadsDirectory();
  const listings = await Promise.all(
    current === legacy
      ? [listDirectory(current)]
      : [listDirectory(current), listDirectory(legacy)]
  );
  return listings.flat();
};

const deleteResources = async (...sources: string[]) => {
  await firstScreenAlreadyDrawn();
  await Promise.all(
    sources.filter(isRemote).flatMap((source) => {
      const path = getResourceCachePath(source);
      return [
        unlinkQuietly(path),
        ...preRne1PathsOf(source).map(unlinkQuietly),
        ...UNFINISHED_SUFFIXES.map((suffix) => unlinkQuietly(path + suffix)),
      ];
    })
  );
};

const remoteSize = async (url: string): Promise<number> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SIZE_LOOKUP_TIMEOUT_MS);
  try {
    const response = await globalThis.fetch(url, {
      method: 'HEAD',
      signal: controller.signal,
    });
    const linked = Number(response.headers.get('x-linked-size'));
    if (linked > 0) return linked;
    return Number(response.headers.get('content-length')) || 0;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
};

const isDownloaded = async (...sources: string[]) =>
  (await Promise.all(sources.map(downloadedPathOf))).every(
    (path) => path !== null
  );

const getFilesTotalSize = async (...sources: string[]) => {
  const sizes = await Promise.all(sources.filter(isRemote).map(remoteSize));
  return sizes.reduce((total, size) => total + size, 0);
};

export const ModelFileFetcher = {
  fetch,
  pauseFetching,
  resumeFetching,
  cancelFetching,
  listDownloadedFiles,
  deleteResources,
  getFilesTotalSize,
  isDownloaded,
};
