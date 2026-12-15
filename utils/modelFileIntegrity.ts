import AsyncStorage from '@react-native-async-storage/async-storage';
import { File } from 'expo-file-system';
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
const UNFINISHED_LOAD_KEY = 'unfinished_model_load';
const VERIFIED_FILES_KEY = 'verified_model_file_identities';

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

type BlobUtil = typeof import('react-native-blob-util').default;

const blobUtilLoadedOnUse = (): BlobUtil =>
  require('react-native-blob-util').default;

const sha256Of = (uri: string) =>
  blobUtilLoadedOnUse().fs.hash(toLocalPath(uri), 'sha256');

interface FileIdentity {
  size: number;
  modifiedAt: number;
}

interface VerifiedRecord {
  size: number;
  modifiedAt: number | null;
  sha256?: string;
}

type VerifiedFiles = Record<string, VerifiedRecord>;

interface CheckOptions {
  onHashing?: () => void;
  ignoreRecord?: boolean;
}

const identityOf = (file: File): FileIdentity | null => {
  const { size, modificationTime } = file;
  if (typeof size !== 'number' || typeof modificationTime !== 'number') {
    return null;
  }
  return { size, modifiedAt: modificationTime };
};

const matchesRecord = (record: VerifiedRecord, identity: FileIdentity) =>
  record.size === identity.size && record.modifiedAt === identity.modifiedAt;

const readVerifiedFiles = async (): Promise<VerifiedFiles> => {
  try {
    const stored = JSON.parse(
      (await AsyncStorage.getItem(VERIFIED_FILES_KEY)) ?? '{}'
    );
    return stored && typeof stored === 'object' && !Array.isArray(stored)
      ? stored
      : {};
  } catch {
    return {};
  }
};

const writeVerifiedFile = async (
  url: string,
  record: VerifiedRecord | null
) => {
  const { [url]: _previous, ...others } = await readVerifiedFiles();
  const next = record ? { ...others, [url]: record } : others;
  await AsyncStorage.setItem(VERIFIED_FILES_KEY, JSON.stringify(next)).catch(
    () => undefined
  );
};

export const forgetVerifiedModelFile = (url: string) =>
  writeVerifiedFile(url, null);

const expectedFileOf = async (
  url: string,
  record: VerifiedRecord | undefined
): Promise<PublishedFile | null> => {
  const published = await fetchPublishedFile(url);
  if (published) return published;
  if (!record?.sha256) return null;
  return { size: record.size, sha256: record.sha256 };
};

const hashAgainst = async (
  file: File,
  expected: PublishedFile,
  { onHashing }: CheckOptions
): Promise<ModelFileCheck> => {
  if (file.size !== expected.size) return 'damaged';
  onHashing?.();
  try {
    const sha256 = await sha256Of(file.uri);
    return sha256.toLowerCase() === expected.sha256 ? 'intact' : 'damaged';
  } catch {
    return 'unknown';
  }
};

export const checkDownloadedModelFile = async (
  url: string,
  options: CheckOptions = {}
): Promise<ModelFileCheck> => {
  const file = new File(downloadedCopyUri(url));
  if (!file.exists) return 'unknown';
  const identity = identityOf(file);
  const record = (await readVerifiedFiles())[url];
  const unchangedSinceVerified =
    !!record && !!identity && matchesRecord(record, identity);
  if (unchangedSinceVerified && !options.ignoreRecord) return 'intact';
  const expected = await expectedFileOf(url, record);
  if (!expected) return 'unknown';
  const check = await hashAgainst(file, expected, options);
  if (check === 'intact') {
    await writeVerifiedFile(url, {
      size: expected.size,
      modifiedAt: identity?.modifiedAt ?? null,
      sha256: expected.sha256,
    });
  }
  if (check === 'damaged') await forgetVerifiedModelFile(url);
  return check;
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

export type VerificationNeed = 'none' | 'due' | 'flagged';

export const verificationNeedOf = async (
  url: string
): Promise<VerificationNeed> => {
  const file = new File(downloadedCopyUri(url));
  if (!file.exists) return 'none';
  if (await lastLoadNeverFinished(url)) return 'flagged';
  const identity = identityOf(file);
  const record = (await readVerifiedFiles())[url];
  const unchangedSinceVerified =
    !!record && !!identity && matchesRecord(record, identity);
  return unchangedSinceVerified ? 'none' : 'due';
};

export const unfinishedModelLoad = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(UNFINISHED_LOAD_KEY);
  } catch {
    return null;
  }
};
