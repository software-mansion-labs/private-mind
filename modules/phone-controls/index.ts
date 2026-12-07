import { requireOptionalNativeModule } from 'expo';

export interface LaunchableApp {
  label: string;
  packageName: string;
}

export type LaunchOutcome = 'launched' | 'choosing-app' | 'failed';

interface NativePhoneControls {
  canPlayFromSearch: () => boolean;
  playFromSearch: (query: string) => Promise<LaunchOutcome>;
  openUri: (uri: string) => Promise<LaunchOutcome>;
  hasFlashlight: () => boolean;
  setFlashlight: (on: boolean) => Promise<boolean>;
  launchableApps: () => LaunchableApp[];
  openApp: (packageName: string) => Promise<boolean>;
}

const nativeModule =
  requireOptionalNativeModule<NativePhoneControls>('PhoneControls');

const safely = <T>(read: () => T, fallback: T): T => {
  try {
    return read();
  } catch {
    return fallback;
  }
};

export const canPlayMusic = (): boolean =>
  safely(() => nativeModule?.canPlayFromSearch() ?? false, false);

export const playMusic = async (query: string): Promise<LaunchOutcome> =>
  (await nativeModule?.playFromSearch(query)) ?? 'failed';

export const canOpenUris = (): boolean => nativeModule !== null;

export const openUri = async (uri: string): Promise<LaunchOutcome> =>
  (await nativeModule?.openUri(uri)) ?? 'failed';

export const hasFlashlight = (): boolean =>
  safely(() => nativeModule?.hasFlashlight() ?? false, false);

export const setFlashlight = async (on: boolean): Promise<boolean> =>
  (await nativeModule?.setFlashlight(on)) ?? false;

export const canOpenApps = (): boolean => nativeModule !== null;

export const launchableApps = (): LaunchableApp[] =>
  safely(() => nativeModule?.launchableApps() ?? [], []);

export const openApp = async (packageName: string): Promise<boolean> =>
  (await nativeModule?.openApp(packageName)) ?? false;
