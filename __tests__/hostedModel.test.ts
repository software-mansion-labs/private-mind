import { getPromptTokenBudget } from '../constants/context-window';
import {
  chatTemplateFlagsFor,
  isWebSearchReady,
} from '../constants/model-profiles';
import type { Model } from '../database/modelRepository';
import {
  HostedAddressError,
  hostedModelRecord,
  hostedSourceOf,
  isHostedModel,
  normalizeHostedAddress,
} from '../utils/hostedModel';
import { hasMemoryForWebSearch } from '../utils/modelCompatibility';

describe('normalizeHostedAddress', () => {
  it.each([
    ['192.168.1.20', 'http://192.168.1.20:8080/v1'],
    [' 192.168.1.20:1234 ', 'http://192.168.1.20:1234/v1'],
    ['http://My-Mac.local:8080/v1/', 'http://my-mac.local:8080/v1'],
    ['100.101.102.103:8080', 'http://100.101.102.103:8080/v1'],
    ['https://mac.example.com', 'https://mac.example.com/v1'],
  ])('reads %s as %s', (input, expected) => {
    expect(normalizeHostedAddress(input)).toBe(expected);
  });

  it.each([
    '8.8.8.8:8080',
    'http://mac.example.com',
    '172.32.0.1',
    '100.128.0.1',
    'http://10.0.0.1@evil.com',
    '',
  ])('refuses %s', (input) => {
    expect(() => normalizeHostedAddress(input)).toThrow(HostedAddressError);
  });
});

describe('a hosted model', () => {
  const record = hostedModelRecord(
    'http://192.168.1.20:8080/v1',
    'mlx-community/Qwen3.5-9B-4bit'
  );
  const model = { ...record, id: 1 } as Model;

  it('round-trips its server and model id through the model record', () => {
    expect(isHostedModel(model)).toBe(true);
    expect(hostedSourceOf(model)).toEqual({
      baseUrl: 'http://192.168.1.20:8080/v1',
      remoteModelId: 'mlx-community/Qwen3.5-9B-4bit',
    });
    expect(model.modelName).toBe('Qwen3.5-9B-4bit (Mac)');
  });

  it('gets a larger prompt budget than an on-device model', () => {
    expect(getPromptTokenBudget(model)).toBe(12288);
  });

  it('turns thinking off through the server chat template', () => {
    expect(chatTemplateFlagsFor(model, false)).toEqual({
      enable_thinking: false,
    });
  });

  it('is not confused with a downloaded model', () => {
    expect(isHostedModel({ modelPath: 'https://hf.co/model.pte' })).toBe(false);
  });
});

it('offers web search although the server does not report a model size', () => {
  const stored = {
    ...hostedModelRecord('http://10.0.0.2:8080/v1', 'big'),
    id: 1,
    parameters: null as unknown as undefined,
    modelSize: null as unknown as undefined,
  };
  expect(isWebSearchReady(stored)).toBe(true);
  expect(hasMemoryForWebSearch(stored)).toBe(true);
});
