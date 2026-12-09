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

export const sourceUrl = (source: unknown): string => {
  if (typeof source !== 'string') {
    throw new Error('A model file source must be a URL or a file path.');
  }
  return source;
};

export const modelFilesDirectory = () => '/rne-cache/react-native-executorch';

export const preRne1DownloadsDirectory = () =>
  '/documents/react-native-executorch';

export const preRne1FileName = (url: string) =>
  url
    .replace(/^https?:\/\//, '')
    .split('#')[0]
    .replace(/[^a-zA-Z0-9._-]/g, '_');

export const downloadedPathOf = jest.fn(
  async (): Promise<string | null> => null
);

export const ModelFileFetcher = {
  fetch: jest.fn(),
  cancelFetching: jest.fn(),
  pauseFetching: jest.fn(async () => undefined),
  resumeFetching: jest.fn(async () => undefined),
  deleteResources: jest.fn(),
  listDownloadedFiles: jest.fn(async () => [] as string[]),
  getFilesTotalSize: jest.fn(async () => 0),
};
