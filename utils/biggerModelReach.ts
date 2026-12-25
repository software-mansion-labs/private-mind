import { fetch } from 'expo/fetch';
import type { Model } from '../database/modelRepository';
import {
  BIGGER_MODEL_RETRY_AFTER_MS,
  HOSTED_OWN_NETWORK_CONNECT_TIMEOUT_MS,
  HOSTED_STAYS_WARM_MS,
  HOSTED_WARM_UP_TIMEOUT_MS,
} from '../constants/hosted-models';
import { readHostedApiKey } from './hostedCredentials';
import { hostedFailureOf, listHostedModels } from './hostedLLMEngine';
import { hostedSourceOf } from './hostedModel';

type HostedModelRef = Pick<Model, 'id' | 'modelPath' | 'tokenizerPath'>;

const WARM_UP_PROMPT = 'hi';

const outOfReachSince = new Map<number, number>();
const lastAnswerFrom = new Map<string, { modelId: number; at: number }>();
const warmingUp = new Set<number>();

export const noteBiggerModelOutOfReach = (model: HostedModelRef) => {
  outOfReachSince.set(model.id, Date.now());
};

export const noteBiggerModelAnswered = (model: HostedModelRef) => {
  outOfReachSince.delete(model.id);
  lastAnswerFrom.set(hostedSourceOf(model).baseUrl, {
    modelId: model.id,
    at: Date.now(),
  });
};

export const biggerModelIsOutOfReach = (model: HostedModelRef): boolean => {
  const since = outOfReachSince.get(model.id);
  return (
    since !== undefined && Date.now() - since < BIGGER_MODEL_RETRY_AFTER_MS
  );
};

export const forgetWhichBiggerModelsAreOutOfReach = () => {
  outOfReachSince.clear();
};

export const resetBiggerModelReach = () => {
  outOfReachSince.clear();
  lastAnswerFrom.clear();
  warmingUp.clear();
};

const isStillWarm = (model: HostedModelRef) => {
  const lastAnswer = lastAnswerFrom.get(hostedSourceOf(model).baseUrl);
  return (
    lastAnswer?.modelId === model.id &&
    Date.now() - lastAnswer.at < HOSTED_STAYS_WARM_MS
  );
};

const loadIntoServerMemory = async (
  baseUrl: string,
  remoteModelId: string,
  apiKey: string | null
) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HOSTED_WARM_UP_TIMEOUT_MS);
  try {
    await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey && { Authorization: `Bearer ${apiKey}` }),
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: remoteModelId,
        messages: [{ role: 'user', content: WARM_UP_PROMPT }],
        max_tokens: 1,
        stream: false,
      }),
    });
  } finally {
    clearTimeout(timer);
  }
};

export const warmUpBiggerModel = async (
  model: HostedModelRef
): Promise<void> => {
  const source = hostedSourceOf(model);
  if (
    !source.answersBeforeAsked ||
    warmingUp.has(model.id) ||
    isStillWarm(model) ||
    biggerModelIsOutOfReach(model)
  ) {
    return;
  }
  warmingUp.add(model.id);
  try {
    const apiKey = await readHostedApiKey(source.baseUrl);
    await listHostedModels(
      source.baseUrl,
      apiKey,
      HOSTED_OWN_NETWORK_CONNECT_TIMEOUT_MS
    );
    await loadIntoServerMemory(source.baseUrl, source.remoteModelId, apiKey);
    noteBiggerModelAnswered(model);
  } catch (error) {
    if (hostedFailureOf(error) === 'unreachable') {
      noteBiggerModelOutOfReach(model);
    }
  } finally {
    warmingUp.delete(model.id);
  }
};
