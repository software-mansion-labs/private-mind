import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library/legacy';
import { Platform } from 'react-native';
import { CLIPBOARD_IMAGE_ID, type RecentImage } from './recentImage';

const SCREENSHOT_SUBTYPE = 'screenshot';
const DATA_URI_PREFIX = /^data:image\/\w+;base64,/;

const canReadLibraryWithoutAsking = async (): Promise<boolean> => {
  if (Platform.OS !== 'ios') return false;
  const permission = await MediaLibrary.getPermissionsAsync(false, ['photo']);
  return permission.granted || permission.accessPrivileges === 'limited';
};

const newestLibraryImage = async (): Promise<RecentImage | null> => {
  if (!(await canReadLibraryWithoutAsking())) return null;
  const page = await MediaLibrary.getAssetsAsync({
    mediaType: MediaLibrary.MediaType.photo,
    sortBy: [[MediaLibrary.SortBy.creationTime, false]],
    first: 1,
  });
  const newest = page.assets[0];
  if (!newest) return null;
  return {
    kind: newest.mediaSubtypes?.includes(SCREENSHOT_SUBTYPE)
      ? 'screenshot'
      : 'photo',
    id: newest.id,
    uri: newest.uri,
    freshSince: newest.creationTime,
  };
};

const copiedImage = async (now: number): Promise<RecentImage | null> => {
  if (!(await Clipboard.hasImageAsync())) return null;
  return {
    kind: 'clipboard',
    id: CLIPBOARD_IMAGE_ID,
    uri: null,
    freshSince: now,
  };
};

export const findRecentImages = async (now: number): Promise<RecentImage[]> => {
  const found = await Promise.all([
    newestLibraryImage().catch(() => null),
    copiedImage(now).catch(() => null),
  ]);
  return found.filter((image): image is RecentImage => image !== null);
};

export const savePastedImage = (dataUri: string): string => {
  const file = new File(Paths.cache, `pasted-${Date.now()}.png`);
  file.create({ overwrite: true });
  file.write(dataUri.replace(DATA_URI_PREFIX, ''), { encoding: 'base64' });
  return file.uri;
};

export const saveCopiedImage = async (): Promise<string | null> => {
  const copied = await Clipboard.getImageAsync({ format: 'png' });
  if (!copied?.data) return null;
  return savePastedImage(copied.data);
};
