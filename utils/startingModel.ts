import type { Model } from '../database/modelRepository';
import { getLastUsedModelId } from './lastUsedModel';

export const pickStartingModel = async (
  candidates: Model[]
): Promise<Model | undefined> => {
  const lastId = await getLastUsedModelId().catch(() => null);
  return candidates.find((m) => m.id === lastId) ?? candidates[0];
};
