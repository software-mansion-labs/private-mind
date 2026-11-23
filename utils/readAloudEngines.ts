import { models } from 'react-native-executorch';
import type { ReadAloudBackend } from '../constants/read-aloud';

export const libraryDefaultBackend = (): ReadAloudBackend | null => {
  const reverb = models.textToSpeech.REVERB;
  const backbone = reverb.DEFAULT.modelPaths.backbone;
  if (backbone === reverb.VULKAN_INT4?.modelPaths.backbone) return 'gpu';
  if (backbone === reverb.XNNPACK_8DA8W?.modelPaths.backbone) return 'cpu';
  return null;
};
