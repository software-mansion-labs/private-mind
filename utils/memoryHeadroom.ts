import { Platform } from 'react-native';
import {
  MEMORY_HEADROOM_MARGIN_GB,
  MODEL_LOAD_COST_GB,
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

export const modelLoadMemoryGB = (modelSizeGB: number): number => {
  const { perSizeGB, baseGB } = MODEL_LOAD_COST_GB[platformRow()];
  return modelSizeGB * perSizeGB + baseGB;
};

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

type SizedModel = { modelSize?: number | null } | null | undefined;

const memoryFreedBy = (unloaded: SizedModel): number =>
  unloaded?.modelSize ? modelLoadMemoryGB(unloaded.modelSize) : 0;

export const hasHeadroomToLoad = (
  model: SizedModel,
  replacing?: SizedModel
): boolean => {
  try {
    const size = model?.modelSize;
    if (!size) return true;
    const available = headroomGB();
    return (
      available === null ||
      available + memoryFreedBy(replacing) >=
        modelLoadMemoryGB(size) + MEMORY_HEADROOM_MARGIN_GB
    );
  } catch {
    return true;
  }
};
