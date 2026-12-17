import { Platform } from 'react-native';
import {
  MEMORY_HEADROOM_MARGIN_GB,
  MODEL_LOAD_SHARE_OF_SIZE,
  STEP_MEMORY_GB,
  type MemoryHungryStep,
} from '../constants/device-memory';
import { getAvailableMemoryBytes } from '../modules/memory-probe';

const BYTES_PER_GB = 1024 ** 3;

export const headroomGB = (): number | null => {
  const bytes = getAvailableMemoryBytes();
  return bytes === null ? null : bytes / BYTES_PER_GB;
};

const platformRow = () => (Platform.OS === 'ios' ? 'ios' : 'android');

export const stepMemoryGB = (step: MemoryHungryStep): number =>
  STEP_MEMORY_GB[platformRow()][step];

export const modelLoadMemoryGB = (modelSizeGB: number): number =>
  modelSizeGB * MODEL_LOAD_SHARE_OF_SIZE[platformRow()];

export const requiredHeadroomGB = (step: MemoryHungryStep): number =>
  stepMemoryGB(step) + MEMORY_HEADROOM_MARGIN_GB;

export const hasHeadroomFor = (step: MemoryHungryStep): boolean => {
  try {
    const available = headroomGB();
    return available === null || available >= requiredHeadroomGB(step);
  } catch {
    return true;
  }
};

export const hasHeadroomToLoad = (
  model?: { modelSize?: number | null } | null
): boolean => {
  try {
    const size = model?.modelSize;
    if (!size) return true;
    const available = headroomGB();
    return (
      available === null ||
      available >= modelLoadMemoryGB(size) + MEMORY_HEADROOM_MARGIN_GB
    );
  } catch {
    return true;
  }
};
