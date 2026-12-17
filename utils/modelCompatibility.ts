import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import { Model } from '../database/modelRepository';
import {
  LOW_MEMORY_DEVICE_GB,
  LOW_MEMORY_DEVICE_IOS_GB,
  STRONG_DEVICE_MEMORY_GB,
} from '../constants/web';
import {
  MODEL_BLOCKED_DEVICE_IDS,
  MODEL_MIN_RAM_GB,
  MODEL_RUNTIME_FOOTPRINT_GB,
} from '../constants/model-memory';
import {
  ANDROID_SYSTEM_RESERVE_GB,
  ANDROID_SYSTEM_RESERVE_SHARE,
  APP_RUNTIME_MEMORY_GB,
  DICTATION_MEMORY_ANDROID_GB,
  DICTATION_MEMORY_IOS_GB,
  DICTATION_SAFETY_MARGIN_GB,
  IOS_JETSAM_SHARE,
  MEMORY_SAFETY_FACTOR,
  MODEL_MEMORY_OVERHEAD_GB,
  WEB_SEARCH_MEMORY_GB,
} from '../constants/device-memory';
import { getAvailableMemoryBytes } from '../modules/memory-probe';
import {
  getWebSearchMinDeviceMemoryGB,
  type ProfileTarget,
} from '../constants/model-profiles';

const getTotalMemoryGB = () =>
  DeviceInfo.getTotalMemorySync() / 1024 / 1024 / 1024;

const nominalDeviceMemoryGB = () => Math.ceil(getTotalMemoryGB());

const RUNTIME_OVERHEAD_MULTIPLIER = 1.3;
const RUNTIME_OVERHEAD_GB = 0.5;

type CompatibilityCheckedModel = Pick<Model, 'modelName' | 'modelSize'>;

export const getModelMemoryRequirement = (
  model: CompatibilityCheckedModel
): number | null => {
  if (!model.modelSize) {
    return null;
  }

  return model.modelSize * RUNTIME_OVERHEAD_MULTIPLIER + RUNTIME_OVERHEAD_GB;
};

const androidSystemReserveGB = (totalGB: number): number =>
  Math.min(ANDROID_SYSTEM_RESERVE_GB, totalGB * ANDROID_SYSTEM_RESERVE_SHARE);

export const appMemoryBudgetForGB = (totalGB: number): number =>
  Platform.OS === 'ios'
    ? totalGB * IOS_JETSAM_SHARE * MEMORY_SAFETY_FACTOR
    : Math.max(0, totalGB - androidSystemReserveGB(totalGB));

export const getAppMemoryBudgetGB = (): number =>
  appMemoryBudgetForGB(getTotalMemoryGB());

export const modelBudgetForGB = (totalGB: number): number =>
  appMemoryBudgetForGB(totalGB) - APP_RUNTIME_MEMORY_GB;

const getModelBudgetGB = (): number => modelBudgetForGB(getTotalMemoryGB());

const getModelMemoryCostGB = (
  model: (Partial<Model> & { modelSize?: number }) | null | undefined
): number | null => {
  if (!model) return null;
  const measuredFootprint =
    model.modelName && MODEL_RUNTIME_FOOTPRINT_GB[model.modelName];
  if (measuredFootprint) return measuredFootprint;
  if (model.modelSize) return model.modelSize + MODEL_MEMORY_OVERHEAD_GB;
  return getModelMemoryRequirement(model as CompatibilityCheckedModel);
};

const isBlockedOnThisDevice = (model: CompatibilityCheckedModel): boolean =>
  MODEL_BLOCKED_DEVICE_IDS[model.modelName]?.includes(
    DeviceInfo.getDeviceId()
  ) ?? false;

export const isModelCompatibleWithRam = (
  model: CompatibilityCheckedModel,
  deviceRamGB: number
): boolean => {
  if (isBlockedOnThisDevice(model)) return false;

  const declaredMinRamGB = MODEL_MIN_RAM_GB[model.modelName];

  if (declaredMinRamGB !== undefined) {
    return Math.ceil(deviceRamGB) >= declaredMinRamGB;
  }

  const cost = getModelMemoryCostGB(model);

  if (cost === null) {
    return true;
  }

  return cost <= modelBudgetForGB(deviceRamGB);
};

const LARGEST_DEVICE_RAM_GB = 64;
const INCOMPATIBLE_LABEL = 'Incompatible';
const UNNAMED_DEVICE = 'this phone';

export const thisDeviceName = (): string => {
  const name = DeviceInfo.getModel();
  return name && name !== 'unknown' ? name : UNNAMED_DEVICE;
};

export const requiredDeviceRamGB = (
  model: CompatibilityCheckedModel,
  reportedShareOfNominal = 1
): number | null => {
  const declaredMinRamGB = MODEL_MIN_RAM_GB[model.modelName];
  if (declaredMinRamGB !== undefined) return declaredMinRamGB;

  const cost = getModelMemoryCostGB(model);
  if (cost === null) return null;

  for (let ramGB = 1; ramGB <= LARGEST_DEVICE_RAM_GB; ramGB++) {
    if (cost <= modelBudgetForGB(ramGB * reportedShareOfNominal)) return ramGB;
  }
  return null;
};

const reportedShareOfNominalRam = (): number => {
  const total = getTotalMemoryGB();
  return total / Math.ceil(total);
};

export const incompatibilityLabel = (
  models: CompatibilityCheckedModel[]
): string => {
  try {
    const runnableHere = models.filter(
      (model) => !isBlockedOnThisDevice(model)
    );
    if (models.length > 0 && runnableHere.length === 0) {
      return `Doesn't run on ${thisDeviceName()}`;
    }
    const share = reportedShareOfNominalRam();
    const requirements = runnableHere
      .map((model) => requiredDeviceRamGB(model, share))
      .filter((ramGB): ramGB is number => ramGB !== null);
    if (requirements.length === 0) return INCOMPATIBLE_LABEL;
    return `Needs ${Math.min(...requirements)} GB RAM`;
  } catch {
    return INCOMPATIBLE_LABEL;
  }
};

export const isModelCompatible = (model: Model): boolean => {
  try {
    return isModelCompatibleWithRam(model, getTotalMemoryGB());
  } catch {
    return true;
  }
};

export const getDeviceMemoryGB = (): number => {
  return getTotalMemoryGB();
};

const lowMemoryHeadroomGB = (): number =>
  Platform.OS === 'ios' ? LOW_MEMORY_DEVICE_IOS_GB : LOW_MEMORY_DEVICE_GB;

export const isMemoryConstrained = (
  model?: { modelSize?: number } | null
): boolean => {
  try {
    const headroom = nominalDeviceMemoryGB() - (model?.modelSize ?? 0);
    return headroom < lowMemoryHeadroomGB();
  } catch {
    return false;
  }
};

export const isHighMemoryDevice = (
  model?: { modelSize?: number } | null
): boolean => {
  try {
    const headroom = nominalDeviceMemoryGB() - (model?.modelSize ?? 0);
    return headroom >= STRONG_DEVICE_MEMORY_GB;
  } catch {
    return false;
  }
};

export const hasMemoryForWebSearch = (
  model?: (ProfileTarget & Partial<Model> & { modelSize?: number }) | null
): boolean => {
  try {
    const required = getWebSearchMinDeviceMemoryGB(model);
    if (required !== undefined && nominalDeviceMemoryGB() < required) {
      return false;
    }

    const cost = getModelMemoryCostGB(model);
    if (cost === null) return true;
    return cost + WEB_SEARCH_MEMORY_GB <= getModelBudgetGB();
  } catch {
    return true;
  }
};

const dictationMemoryGB = () =>
  Platform.OS === 'ios' ? DICTATION_MEMORY_IOS_GB : DICTATION_MEMORY_ANDROID_GB;

export const hasMemoryForDictation = (
  model?: (Partial<Model> & { modelSize?: number }) | null
): boolean => {
  try {
    const availableBytes = getAvailableMemoryBytes();
    if (availableBytes !== null) {
      const availableGB = availableBytes / 1024 / 1024 / 1024;
      return availableGB >= dictationMemoryGB() + DICTATION_SAFETY_MARGIN_GB;
    }

    const cost = getModelMemoryCostGB(model);
    if (cost === null) return true;
    return cost + dictationMemoryGB() <= getModelBudgetGB();
  } catch {
    return true;
  }
};
