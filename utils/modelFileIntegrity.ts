import AsyncStorage from '@react-native-async-storage/async-storage';
import { File } from 'expo-file-system';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { downloadedCopyUri } from './downloadedCopy';
import { toLocalPath } from './localPath';

export type ModelFileCheck = 'intact' | 'damaged' | 'unknown';

interface PublishedFile {
  size: number;
  sha256: string;
}

interface ListingEntry {
  path?: unknown;
  lfs?: { oid?: unknown; size?: unknown };
}

const HUGGING_FACE_FILE =
  /^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/([^/]+)\/(.+)$/;
const PUBLISHED_FILE_TIMEOUT_MS = 8000;
const VERIFIED_FILES_KEY = 'verified_model_files';
const UNFINISHED_LOAD_KEY = 'unfinished_model_load';

export const publishedListingOf = (
  url: string
): { listingUrl: string; path: string } | null => {
  const match = HUGGING_FACE_FILE.exec(url);
  if (!match) return null;
  const [, repo, revision, path] = match;
  const slash = path.lastIndexOf('/');
  const directory = slash === -1 ? '' : `/${path.slice(0, slash)}`;
  return {
    listingUrl: `https://huggingface.co/api/models/${repo}/tree/${revision}${directory}`,
    path,
  };
};

const publishedFileIn = (
  listing: unknown,
  path: string
): PublishedFile | null => {
  if (!Array.isArray(listing)) return null;
  const entry = (listing as ListingEntry[]).find(
    (candidate) => candidate?.path === path
  );
  const { oid, size } = entry?.lfs ?? {};
  if (typeof oid !== 'string' || typeof size !== 'number') return null;
  return { size, sha256: oid.toLowerCase() };
};

const fetchPublishedFile = async (
  url: string
): Promise<PublishedFile | null> => {
  const listing = publishedListingOf(url);
  if (!listing) return null;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), PUBLISHED_FILE_TIMEOUT_MS);
  try {
    const response = await fetch(listing.listingUrl, { signal: abort.signal });
    if (!response.ok) return null;
    return publishedFileIn(await response.json(), listing.path);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const sha256Of = (uri: string) =>
  ReactNativeBlobUtil.fs.hash(toLocalPath(uri), 'sha256');

export const checkDownloadedModelFile = async (
  url: string
): Promise<ModelFileCheck> => {
  const file = new File(downloadedCopyUri(url));
  if (!file.exists) return 'unknown';
  const published = await fetchPublishedFile(url);
  if (!published) return 'unknown';
  if (file.size !== published.size) return 'damaged';
  try {
    const sha256 = await sha256Of(file.uri);
    return sha256.toLowerCase() === published.sha256 ? 'intact' : 'damaged';
  } catch {
    return 'unknown';
  }
};

const readVerifiedFiles = async (): Promise<string[]> => {
  try {
    const stored = JSON.parse(
      (await AsyncStorage.getItem(VERIFIED_FILES_KEY)) ?? '[]'
    );
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
};

export const isVerifiedModelFile = async (url: string) =>
  (await readVerifiedFiles()).includes(url);

export const rememberVerifiedModelFile = async (url: string) => {
  const verified = await readVerifiedFiles();
  if (verified.includes(url)) return;
  await AsyncStorage.setItem(
    VERIFIED_FILES_KEY,
    JSON.stringify([...verified, url])
  );
};

export const forgetVerifiedModelFile = async (url: string) => {
  const verified = await readVerifiedFiles();
  if (!verified.includes(url)) return;
  await AsyncStorage.setItem(
    VERIFIED_FILES_KEY,
    JSON.stringify(verified.filter((candidate) => candidate !== url))
  );
};

export const noteModelLoadStarting = (url: string) =>
  AsyncStorage.setItem(UNFINISHED_LOAD_KEY, url).catch(() => undefined);

export const noteModelLoadSettled = () =>
  AsyncStorage.removeItem(UNFINISHED_LOAD_KEY).catch(() => undefined);

const lastLoadNeverFinished = async (url: string) => {
  try {
    return (await AsyncStorage.getItem(UNFINISHED_LOAD_KEY)) === url;
  } catch {
    return false;
  }
};

export const verifyDownloadedModelFile = async (
  url: string
): Promise<ModelFileCheck> => {
  const check = await checkDownloadedModelFile(url);
  if (check === 'intact') await rememberVerifiedModelFile(url);
  return check;
};

export const isUnverifiedAndDamaged = async (url: string): Promise<boolean> => {
  if (await isVerifiedModelFile(url)) return false;
  return (await verifyDownloadedModelFile(url)) === 'damaged';
};

export const isDamagedAfterUnfinishedLoad = async (
  url: string
): Promise<boolean> => {
  if (!(await lastLoadNeverFinished(url))) return false;
  return isUnverifiedAndDamaged(url);
};
