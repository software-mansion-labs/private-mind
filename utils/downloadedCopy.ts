import { File } from 'expo-file-system';
import { getResourceCachePath } from 'react-native-executorch';
import { preRne1DownloadsDirectory, preRne1FileName } from './modelFileFetcher';

const REMOTE_SOURCE = /^https?:\/\//;
const FILE_SCHEME = 'file://';

const asFileUri = (path: string) =>
  path.startsWith(FILE_SCHEME) ? path : `${FILE_SCHEME}${path}`;

const fileExists = (uri: string) => {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
};

const currentCopyUri = (url: string) => asFileUri(getResourceCachePath(url));

const preRne1CopyUri = (url: string) =>
  asFileUri(`${preRne1DownloadsDirectory()}/${preRne1FileName(url)}`);

export const downloadedCopyUri = (url: string) => {
  const current = currentCopyUri(url);
  if (fileExists(current)) return current;
  const preRne1 = preRne1CopyUri(url);
  return fileExists(preRne1) ? preRne1 : current;
};

export const hasDownloadedCopy = (source: unknown) =>
  typeof source === 'string' &&
  REMOTE_SOURCE.test(source) &&
  fileExists(downloadedCopyUri(source));

export const preferDownloadedCopy = <Source>(
  source: Source
): Source | string =>
  hasDownloadedCopy(source) ? downloadedCopyUri(source as string) : source;
