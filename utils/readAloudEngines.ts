import { models } from 'react-native-executorch';
import type { ReadAloudBackend } from '../constants/read-aloud';

export const libraryDefaultBackend = (): ReadAloudBackend | null => {
  const reverb = models.textToSpeech.REVERB;
  const backbone = reverb.DEFAULT.modelPaths.backbone;
  if (backbone === reverb.VULKAN_INT4?.modelPaths.backbone) return 'gpu';
  if (backbone === reverb.XNNPACK_8DA8W?.modelPaths.backbone) return 'cpu';
  return null;
};

const PREFERRED_AUTO_BACKEND: ReadAloudBackend = 'cpu';

export const autoPrimaryBackend = (): ReadAloudBackend | null => {
  const reverb = models.textToSpeech.REVERB;
  const hasBothEngines = Boolean(reverb.VULKAN_INT4 && reverb.XNNPACK_8DA8W);
  return hasBothEngines ? PREFERRED_AUTO_BACKEND : libraryDefaultBackend();
};

const ENGINE_FAULT_CODES: readonly string[] = [
  'LOAD_FAILED',
  'EXECUTION_FAILED',
  'UNKNOWN',
];

const LIBRARY_ERROR_NAME = 'RnExecuTorchError';

export const isEngineFault = (error: unknown): boolean => {
  if (error === null || typeof error !== 'object') return false;
  const { name, code } = error as { name?: unknown; code?: unknown };
  return (
    name === LIBRARY_ERROR_NAME &&
    typeof code === 'string' &&
    ENGINE_FAULT_CODES.includes(code)
  );
};
