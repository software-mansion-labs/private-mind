import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { rateApp, storeReviewUrl } from '../utils/rateApp';

const setPlatform = (os: 'ios' | 'android') =>
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

beforeEach(() => {
  jest.clearAllMocks();
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue('12');
  (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

describe('rating the app from settings', () => {
  it('opens the review form on the App Store for iOS and the listing on Google Play otherwise', () => {
    expect(storeReviewUrl('ios')).toBe(
      'https://apps.apple.com/app/private-mind/id6746713439?action=write-review'
    );
    expect(storeReviewUrl('android')).toBe(
      'https://play.google.com/store/apps/details?id=com.swmansion.privatemind'
    );
  });

  it('counts the visit as the review ask, so the automatic prompt waits', async () => {
    setPlatform('android');

    await rateApp();

    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      'last_review_prompt_count',
      '12'
    );
    expect(Linking.openURL).toHaveBeenCalledWith(storeReviewUrl('android'));
  });

  it('keeps the app usable when the store cannot be opened', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    (Linking.openURL as jest.Mock).mockRejectedValueOnce(new Error('no store'));

    await expect(rateApp()).resolves.toBeUndefined();
  });
});
