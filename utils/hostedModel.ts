import type { Model } from '../database/modelRepository';
import { HOSTED_MODEL_FAMILY } from '../constants/hosted-models';

const HOSTED_PATH_PREFIX = 'hosted:';
const DEFAULT_PORT = '8080';
const API_PATH = '/v1';

const PRIVATE_HOST =
  /^(localhost|127(\.\d{1,3}){3}|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|169\.254(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])(\.\d{1,3}){2}|[a-z0-9-]+\.local)$/i;

const ADDRESS = /^(?:(https?):\/\/)?([a-z0-9.-]+)(?::(\d{1,5}))?(?:\/v1)?\/?$/i;

export class HostedAddressError extends Error {}

export const normalizeHostedAddress = (input: string): string => {
  const match = ADDRESS.exec(input.trim());
  if (!match) {
    throw new HostedAddressError('Enter an address like 192.168.1.20:8080.');
  }
  const [, scheme, host, port] = match;
  const protocol = scheme?.toLowerCase() ?? 'http';
  if (protocol === 'http' && !PRIVATE_HOST.test(host)) {
    throw new HostedAddressError(
      'Outside your own network the address must start with https://.'
    );
  }
  const portPart = port ?? (scheme ? undefined : DEFAULT_PORT);
  return `${protocol}://${host.toLowerCase()}${portPart ? `:${portPart}` : ''}${API_PATH}`;
};

export const isHostedModel = (
  model: Pick<Model, 'modelPath'> | null | undefined
): boolean => !!model?.modelPath?.startsWith(HOSTED_PATH_PREFIX);

export const hostedSourceOf = (
  model: Pick<Model, 'modelPath' | 'tokenizerPath'>
) => ({
  baseUrl: model.modelPath.slice(HOSTED_PATH_PREFIX.length),
  remoteModelId: model.tokenizerPath,
});

export const hostedModelName = (remoteModelId: string): string =>
  `${remoteModelId.split('/').pop() || remoteModelId} (Mac)`;

export const hostedModelRecord = (
  baseUrl: string,
  remoteModelId: string
): Omit<Model, 'id'> => ({
  modelName: hostedModelName(remoteModelId),
  family: HOSTED_MODEL_FAMILY,
  source: 'local',
  isDownloaded: true,
  modelPath: `${HOSTED_PATH_PREFIX}${baseUrl}`,
  tokenizerPath: remoteModelId,
  tokenizerConfigPath: '',
});
