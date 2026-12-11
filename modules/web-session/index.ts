import { requireOptionalNativeModule } from 'expo';

interface NativeWebSession {
  clearWebsiteData: () => Promise<void>;
  shareCookiesWithFetch: () => Promise<number>;
}

const nativeModule =
  requireOptionalNativeModule<NativeWebSession>('WebSession');

export const canClearWebsiteData = (): boolean => nativeModule !== null;

export const clearWebsiteData = async (): Promise<boolean> => {
  if (!nativeModule) return false;
  await nativeModule.clearWebsiteData();
  return true;
};

export const shareBrowserCookiesWithFetch = async (): Promise<void> => {
  try {
    await nativeModule?.shareCookiesWithFetch();
  } catch (error) {
    console.warn('Could not share browser cookies with fetch', error);
  }
};
