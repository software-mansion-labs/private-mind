import type { Model } from '../database/modelRepository';
import {
  HOSTED_MODEL_FAMILY,
  HOSTED_PORTS_TRIED_WITHOUT_ONE,
  type HostedPlace,
} from '../constants/hosted-models';

const HOSTED_PATH_PREFIX = 'hosted:';
const DEFAULT_API_PATH = '/v1';
const ENDS_WITH_API_VERSION = /\/v\d+$/;

const PRIVATE_HOST =
  /^(localhost|127(\.\d{1,3}){3}|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|169\.254(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])(\.\d{1,3}){2}|[a-z0-9-]+\.local)$/i;

const ADDRESS =
  /^(?:(https?):\/\/)?([a-z0-9.-]+)(?::(\d{1,5}))?((?:\/[a-z0-9._~-]+)*)\/?$/i;

export class HostedAddressError extends Error {}

const apiPathOf = (path: string) => {
  if (!path) return DEFAULT_API_PATH;
  return ENDS_WITH_API_VERSION.test(path) ? path : `${path}${DEFAULT_API_PATH}`;
};

export const hostedAddressCandidates = (input: string): string[] => {
  const match = ADDRESS.exec(input.trim());
  if (!match) {
    throw new HostedAddressError(
      'Enter an address like 192.168.1.20 or openrouter.ai/api.'
    );
  }
  const [, scheme, rawHost, port, path] = match;
  const host = rawHost.toLowerCase();
  const onOwnNetwork = PRIVATE_HOST.test(host);
  const protocol = scheme?.toLowerCase() ?? (onOwnNetwork ? 'http' : 'https');
  if (protocol === 'http' && !onOwnNetwork) {
    throw new HostedAddressError(
      'Outside your own network the address must start with https://.'
    );
  }
  const apiPath = apiPathOf(path);
  const portIsOpen = !port && !scheme && onOwnNetwork;
  const ports = portIsOpen ? HOSTED_PORTS_TRIED_WITHOUT_ONE : [port];
  return ports.map(
    (candidate) =>
      `${protocol}://${host}${candidate ? `:${candidate}` : ''}${apiPath}`
  );
};

export const isHostedModel = (
  model: Pick<Model, 'modelPath'> | null | undefined
): boolean => !!model?.modelPath?.startsWith(HOSTED_PATH_PREFIX);

const baseUrlOf = (model: Pick<Model, 'modelPath'>) =>
  model.modelPath.slice(HOSTED_PATH_PREFIX.length);

const hostOf = (baseUrl: string) =>
  baseUrl.replace(/^https?:\/\//, '').replace(/[:/].*$/, '');

export const hostedPlaceAt = (baseUrl: string): HostedPlace => {
  const host = hostOf(baseUrl);
  return { host, onOwnNetwork: PRIVATE_HOST.test(host) };
};

export const hostedPlaceOf = (
  model: Pick<Model, 'modelPath'> | null | undefined
): HostedPlace | null =>
  model && isHostedModel(model) ? hostedPlaceAt(baseUrlOf(model)) : null;

export const runsOnOwnNetwork = (
  model: Pick<Model, 'modelPath'> | null | undefined
): boolean => hostedPlaceOf(model)?.onOwnNetwork ?? false;

export const hostedSourceOf = (
  model: Pick<Model, 'modelPath' | 'tokenizerPath'>
) => ({
  baseUrl: baseUrlOf(model),
  remoteModelId: model.tokenizerPath,
  answersBeforeAsked: hostedPlaceAt(baseUrlOf(model)).onOwnNetwork,
});

export const hostedModelName = (
  baseUrl: string,
  remoteModelId: string
): string => {
  const place = hostedPlaceAt(baseUrl);
  const shortId = remoteModelId.split('/').pop() || remoteModelId;
  return `${shortId} (${place.onOwnNetwork ? 'your computer' : place.host})`;
};

export const hostedModelRecord = (
  baseUrl: string,
  remoteModelId: string
): Omit<Model, 'id'> => ({
  modelName: hostedModelName(baseUrl, remoteModelId),
  family: HOSTED_MODEL_FAMILY,
  source: 'local',
  isDownloaded: true,
  modelPath: `${HOSTED_PATH_PREFIX}${baseUrl}`,
  tokenizerPath: remoteModelId,
  tokenizerConfigPath: '',
});

const addressIn = (baseUrl: string): string =>
  baseUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

export const hostedModelRecordAmong = (
  models: Pick<Model, 'modelName' | 'modelPath' | 'tokenizerPath'>[],
  baseUrl: string,
  remoteModelId: string
): Omit<Model, 'id'> => {
  const record = hostedModelRecord(baseUrl, remoteModelId);
  const nameBelongsToAnotherModel = models.some(
    (model) =>
      model.modelName === record.modelName && !isSameHostedModel(model, record)
  );
  if (!nameBelongsToAnotherModel) return record;
  const shortId = remoteModelId.split('/').pop() || remoteModelId;
  return { ...record, modelName: `${shortId} (${addressIn(baseUrl)})` };
};

export const isSameHostedModel = (
  one: Pick<Model, 'modelPath' | 'tokenizerPath'>,
  other: Pick<Model, 'modelPath' | 'tokenizerPath'>
): boolean =>
  isHostedModel(one) &&
  one.modelPath === other.modelPath &&
  one.tokenizerPath === other.tokenizerPath;

export const biggerModelAmong = <T extends Pick<Model, 'id' | 'modelPath'>>(
  models: T[],
  chosenId: number | null = null
): T | null => {
  const connected = models.filter(isHostedModel);
  return (
    connected.find((model) => model.id === chosenId) ??
    connected.reduce<T | null>(
      (newest, model) => (!newest || model.id > newest.id ? model : newest),
      null
    )
  );
};

export interface HostedPairing {
  address: string;
  apiKey: string;
}

const NOTHING_PAIRED: HostedPairing = { address: '', apiKey: '' };

const hostTypedIn = (address: string) =>
  address
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/[:/].*$/, '');

export const addressIsOnOwnNetwork = (address: string): boolean =>
  PRIVATE_HOST.test(hostTypedIn(address));

export const hostedPairingFromLink = (params: {
  address?: string | string[];
  key?: string | string[];
}): HostedPairing => {
  const address = typeof params.address === 'string' ? params.address : '';
  const apiKey = typeof params.key === 'string' ? params.key : '';
  if (!address) return NOTHING_PAIRED;
  return addressIsOnOwnNetwork(address)
    ? { address, apiKey }
    : { address, apiKey: '' };
};
