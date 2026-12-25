import * as SecureStore from 'expo-secure-store';
import type { Model } from '../database/modelRepository';
import { hostedSourceOf, isHostedModel } from './hostedModel';

const KEY_PREFIX = 'hosted-key.';

const slotFor = (baseUrl: string) =>
  `${KEY_PREFIX}${baseUrl.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

export const saveHostedApiKey = async (
  baseUrl: string,
  apiKey: string
): Promise<void> => {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    await SecureStore.deleteItemAsync(slotFor(baseUrl));
    return;
  }
  await SecureStore.setItemAsync(slotFor(baseUrl), trimmed);
};

export const readHostedApiKey = async (
  baseUrl: string
): Promise<string | null> => SecureStore.getItemAsync(slotFor(baseUrl));

export const forgetHostedApiKeyNoModelUses = async (
  removed: Pick<Model, 'modelPath' | 'tokenizerPath'>,
  remaining: Pick<Model, 'modelPath' | 'tokenizerPath'>[]
): Promise<void> => {
  if (!isHostedModel(removed)) return;
  const { baseUrl } = hostedSourceOf(removed);
  const stillUsed = remaining.some(
    (model) => isHostedModel(model) && hostedSourceOf(model).baseUrl === baseUrl
  );
  if (!stillUsed) await SecureStore.deleteItemAsync(slotFor(baseUrl));
};
