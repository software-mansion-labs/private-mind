export const IOS_JETSAM_SHARE = 0.6;

export const MEMORY_SAFETY_FACTOR = 0.95;

export const ANDROID_SYSTEM_RESERVE_GB = 2.5;

export const ANDROID_SYSTEM_RESERVE_SHARE = 0.5;

export const APP_RUNTIME_MEMORY_GB = 0.5;

export const MODEL_MEMORY_OVERHEAD_GB = 0.3;

export const WEB_SEARCH_MEMORY_GB = 0.3;

// Measured costs and how to re-measure them: docs/MEMORY_HEADROOM.md
export type MemoryHungryStep =
  | 'dictation'
  | 'digest'
  | 'toolPrefix'
  | 'documents'
  | 'webSearch'
  | 'image'
  | 'readAloud';

export const STEP_MEMORY_GB: Record<
  'ios' | 'android',
  Record<MemoryHungryStep, number>
> = {
  ios: {
    dictation: 0.8,
    digest: 0.8,
    toolPrefix: 0.8,
    documents: 0.9,
    webSearch: 1.0,
    image: 0.8,
    readAloud: 0.5,
  },
  android: {
    dictation: 0.3,
    digest: 0.1,
    toolPrefix: 0.1,
    documents: 0.2,
    webSearch: 0.1,
    image: 0.3,
    readAloud: 0.6,
  },
};

export const MODEL_LOAD_COST_GB: Record<
  'ios' | 'android',
  { perSizeGB: number; baseGB: number }
> = {
  ios: { perSizeGB: 1.0, baseGB: 0 },
  android: { perSizeGB: 0.45, baseGB: 0.5 },
};

export const MEASURED_ANDROID_LOAD_COST_GB: Readonly<Record<string, number>> = {
  'LFM 2.5 - 1.2B': 0.65,
};

export const MEMORY_HEADROOM_MARGIN_GB = 0.2;

export const NO_MEMORY_TO_START_MODEL_COPY =
  'Not enough free memory to start this model. Close other apps or pick a smaller model.';
