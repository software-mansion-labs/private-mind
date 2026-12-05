import type { ModelResult } from './types';

export const MODEL_CATALOG_IDS: Record<string, string> = {
  'Qwen 3 - 0.6B': 'qwen3-0.6b',
  'Qwen 3 - 1.7B': 'qwen3-1.7b',
  'LLaMA 3.2 - 1B - SpinQuant': 'llama3.2-1b',
  'LLaMA 3.2 - 3B - SpinQuant': 'llama3.2-3b',
  'Qwen 2.5 - 0.5B': 'qwen2.5-0.5b',
  'Qwen 2.5 - 1.5B': 'qwen2.5-1.5b',
  'Qwen 2.5 - 3B': 'qwen2.5-3b',
  'LFM 2.5 - 1.2B': 'lfm2.5-1.2b',
  'LFM 2.5 VL - 1.6B': 'lfm2.5-vl-1.6b',
  'LFM 2.5 VL - 450M': 'lfm2.5-vl-450m',
  'LFM 3 - 1.7B': 'lfm3-1.7b',
  'LFM 3 VL - 2B': 'lfm3-vl-2b',
  'Qwen 3.5 - 0.8B': 'qwen3.5-0.8b',
  'Bielik - v3.0': 'bielik-v3.0',
  'Gemma 4 - 2B': 'gemma4-2b',
  'Gemma 4 VL - 2B': 'gemma4-vl-2b',
};

const slugOf = (modelName: string): string =>
  modelName
    .toLowerCase()
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, '-');

export const catalogIdOf = (modelName: string): string =>
  MODEL_CATALOG_IDS[modelName] ?? slugOf(modelName);

export const modelCatalogId = (
  model: Pick<ModelResult, 'modelName' | 'catalogId'>
): string => model.catalogId ?? catalogIdOf(model.modelName);

export const REFERENCE_SCORE_VERSION = 3;

export const REFERENCE_MODEL_IDS: readonly string[] = [
  'qwen2.5-0.5b',
  'lfm2.5-1.2b',
  'qwen3.5-0.8b',
];

export const isReferenceModel = (
  model: Pick<ModelResult, 'modelName' | 'catalogId'>
): boolean => REFERENCE_MODEL_IDS.includes(modelCatalogId(model));
