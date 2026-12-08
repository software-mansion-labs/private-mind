import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export type LseAtomics = 'present' | 'absent' | 'not-arm64' | 'unknown';

interface NativeCpuFeatures {
  readLseAtomics: () => string;
}

const REPORTED_LSE_ATOMICS: readonly string[] = [
  'present',
  'absent',
  'not-arm64',
];

const nativeModule =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<NativeCpuFeatures>('CpuFeatures')
    : null;

const isReportedLseAtomics = (value: unknown): value is LseAtomics =>
  typeof value === 'string' && REPORTED_LSE_ATOMICS.includes(value);

export const readLseAtomicsFromHwcap = (): LseAtomics => {
  if (!nativeModule) return 'unknown';
  try {
    const reported = nativeModule.readLseAtomics();
    return isReportedLseAtomics(reported) ? reported : 'unknown';
  } catch (error) {
    console.warn('Unable to read AT_HWCAP:', error);
    return 'unknown';
  }
};
