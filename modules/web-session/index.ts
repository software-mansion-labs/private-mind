import { requireOptionalNativeModule } from 'expo';

interface NativeWebSession {
  clearWebsiteData: () => Promise<void>;
}

const nativeModule =
  requireOptionalNativeModule<NativeWebSession>('WebSession');

export const canClearWebsiteData = (): boolean => nativeModule !== null;

export const clearWebsiteData = async (): Promise<boolean> => {
  if (!nativeModule) return false;
  await nativeModule.clearWebsiteData();
  return true;
};
