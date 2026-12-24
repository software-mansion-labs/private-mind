import { Platform } from 'react-native';
import {
  MEASURED_ANDROID_LOAD_COST_GB,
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

type SizedModel =
  { modelSize?: number | null; modelName?: string } | null | undefined;

const measuredLoadCostGB = (model: SizedModel): number | undefined =>
  Platform.OS === 'android' && model?.modelName
    ? MEASURED_ANDROID_LOAD_COST_GB[model.modelName]
    : undefined;

const loadCostGB = (model: SizedModel): number | null => {
  const measured = measuredLoadCostGB(model);
  if (measured !== undefined) return measured;
  return model?.modelSize ? modelLoadMemoryGB(model.modelSize) : null;
};

export const hasHeadroomToLoad = (
  model: SizedModel,
  replacing?: SizedModel
): boolean => {
  try {
    const cost = loadCostGB(model);
    if (cost === null) return true;
    const available = headroomGB();
    return (
      available === null ||
      available + (loadCostGB(replacing) ?? 0) >=
        cost + MEMORY_HEADROOM_MARGIN_GB
    );
  } catch {
    return true;
  }
};
