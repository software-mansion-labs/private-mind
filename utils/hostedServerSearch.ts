import type { HostedFailure } from '../constants/hosted-models';
import {
  hostedFailureOf,
  hostedKeyIsRefused,
  listHostedModels,
} from './hostedLLMEngine';
import { hostedAddressCandidates, hostedPlaceAt } from './hostedModel';

export interface HostedServer {
  baseUrl: string;
  modelIds: string[];
}

export class HostedServerNotFound extends Error {
  constructor(readonly failure: HostedFailure) {
    super(`No server answered: ${failure}`);
  }
}

const mostTellingOf = (
  failures: HostedFailure[],
  apiKey: string | null
): HostedFailure => {
  const telling =
    failures.find((failure) => failure !== 'unreachable') ?? 'unreachable';
  return telling === 'keyRefused' && !apiKey ? 'keyMissing' : telling;
};

export const findHostedServer = async (
  address: string,
  apiKey: string | null
): Promise<HostedServer> => {
  const attempts = hostedAddressCandidates(address).map(async (baseUrl) => ({
    baseUrl,
    modelIds: await listHostedModels(baseUrl, apiKey),
  }));
  const outcomes = await Promise.allSettled(attempts);
  const answered = outcomes.find((outcome) => outcome.status === 'fulfilled');
  if (answered) {
    const { baseUrl } = answered.value;
    const asksForAKey = !hostedPlaceAt(baseUrl).onOwnNetwork;
    if (asksForAKey && (await hostedKeyIsRefused(baseUrl, apiKey))) {
      throw new HostedServerNotFound(apiKey ? 'keyRefused' : 'keyMissing');
    }
    return answered.value;
  }
  throw new HostedServerNotFound(
    mostTellingOf(
      outcomes.map((outcome) =>
        outcome.status === 'rejected'
          ? hostedFailureOf(outcome.reason)
          : 'other'
      ),
      apiKey
    )
  );
};

export const hostedModelsMatching = (
  modelIds: string[],
  search: string
): string[] => {
  const wanted = search.trim().toLowerCase();
  if (!wanted) return modelIds;
  return modelIds.filter((id) => id.toLowerCase().includes(wanted));
};
