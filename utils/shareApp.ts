import { Share } from 'react-native';
import { shareAppMessage } from '../constants/copy/share-app';
import { APP_SITE_URL } from '../constants/store-links';

export const SHARE_APP_MESSAGE = shareAppMessage(APP_SITE_URL);

export const shareApp = async (): Promise<boolean> => {
  try {
    const result = await Share.share({ message: SHARE_APP_MESSAGE });
    return result.action === Share.sharedAction;
  } catch (error) {
    console.warn('Sharing the app failed', error);
    return false;
  }
};
