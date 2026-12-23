import { getPromptTokenBudget } from '../constants/context-window';
import {
  chatTemplateFlagsFor,
  isWebSearchReady,
} from '../constants/model-profiles';
import type { Model } from '../database/modelRepository';
import {
  addressIsOnOwnNetwork,
  biggerModelAmong,
  HostedAddressError,
  hostedAddressCandidates,
  hostedModelRecord,
  hostedModelRecordAmong,
  hostedPairingFromLink,
  hostedSourceOf,
  isHostedModel,
  isSameHostedModel,
} from '../utils/hostedModel';
import { hasMemoryForWebSearch } from '../utils/modelCompatibility';

describe('hostedAddressCandidates', () => {
  it.each([
    [' 192.168.1.20:1234 ', 'http://192.168.1.20:1234/v1'],
    ['http://My-Mac.local:8080/v1/', 'http://my-mac.local:8080/v1'],
    ['100.101.102.103:8080', 'http://100.101.102.103:8080/v1'],
    ['https://mac.example.com', 'https://mac.example.com/v1'],
    ['openrouter.ai/api', 'https://openrouter.ai/api/v1'],
    ['https://openrouter.ai/api/v1', 'https://openrouter.ai/api/v1'],
    ['api.example.com/openai/v2/', 'https://api.example.com/openai/v2'],
  ])('reads %s as %s', (input, expected) => {
    expect(hostedAddressCandidates(input)).toEqual([expected]);
  });

  it('tries the usual server ports when a bare home address names none', () => {
    expect(hostedAddressCandidates('192.168.1.20')).toEqual([
      'http://192.168.1.20:11434/v1',
      'http://192.168.1.20:1234/v1',
      'http://192.168.1.20:8080/v1',
    ]);
  });

  it.each([
    'http://8.8.8.8:8080',
    'http://mac.example.com',
    'http://172.32.0.1',
    'http://10.0.0.1@evil.com',
    '10.0.0.1/v1?key=1',
    '',
  ])('refuses %s', (input) => {
    expect(() => hostedAddressCandidates(input)).toThrow(HostedAddressError);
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
      answersBeforeAsked: true,
    });
    expect(model.modelName).toBe('Qwen3.5-9B-4bit (your computer)');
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

it('names a model at an outside service after that service', () => {
  expect(
    hostedModelRecord('https://openrouter.ai/api/v1', 'qwen/qwen3-32b')
      .modelName
  ).toBe('qwen3-32b (openrouter.ai)');
});

it('recognises the same model at the same server, so its key can be replaced', () => {
  const added = hostedModelRecord('http://10.0.0.2:8080/v1', 'big');
  expect(
    isSameHostedModel(
      added,
      hostedModelRecord('http://10.0.0.2:8080/v1', 'big')
    )
  ).toBe(true);
  expect(
    isSameHostedModel(
      added,
      hostedModelRecord('http://10.0.0.3:8080/v1', 'big')
    )
  ).toBe(false);
});

it('picks the most recently connected model as the bigger one', () => {
  const onDevice = { id: 9, modelPath: 'file:///models/small.pte' };
  const older = { id: 3, modelPath: 'hosted:http://10.0.0.2:11434/v1' };
  const newer = { id: 5, modelPath: 'hosted:https://openrouter.ai/api/v1' };

  expect(biggerModelAmong([older, onDevice, newer])).toBe(newer);
  expect(biggerModelAmong([onDevice])).toBeNull();
});

it('prefers the connected model the user chose as the bigger one', () => {
  const onDevice = { id: 9, modelPath: 'file:///models/small.pte' };
  const chosen = { id: 3, modelPath: 'hosted:http://10.0.0.2:11434/v1' };
  const newer = { id: 5, modelPath: 'hosted:https://openrouter.ai/api/v1' };

  expect(biggerModelAmong([chosen, onDevice, newer], chosen.id)).toBe(chosen);
});

it('falls back to the newest connected model once the chosen one is gone', () => {
  const newer = { id: 5, modelPath: 'hosted:https://openrouter.ai/api/v1' };
  const onDevice = { id: 9, modelPath: 'file:///models/small.pte' };

  expect(biggerModelAmong([newer, onDevice], 3)).toBe(newer);
  expect(biggerModelAmong([newer, onDevice], onDevice.id)).toBe(newer);
});

it('tells two computers with the same model apart by their address', () => {
  const first = hostedModelRecord('http://10.0.0.2:11434/v1', 'gemma3:4b');

  expect(
    hostedModelRecordAmong([first], 'http://10.0.0.3:11434/v1', 'gemma3:4b')
      .modelName
  ).toBe('gemma3:4b (10.0.0.3:11434)');
  expect(
    hostedModelRecordAmong([first], 'http://10.0.0.2:11434/v1', 'gemma3:4b')
      .modelName
  ).toBe(first.modelName);
});

describe('A pairing link from the computer', () => {
  it('fills in the address and the key of a computer on the own network', () => {
    expect(
      hostedPairingFromLink({ address: '192.168.1.20:8091', key: 'abc' })
    ).toEqual({ address: '192.168.1.20:8091', apiKey: 'abc' });
    expect(
      hostedPairingFromLink({ address: 'my-mac.local:8091', key: 'abc' })
    ).toEqual({ address: 'my-mac.local:8091', apiKey: 'abc' });
  });

  it('never takes a key from a link that points outside the own network', () => {
    expect(
      hostedPairingFromLink({ address: 'evil.example.com/api', key: 'abc' })
    ).toEqual({ address: 'evil.example.com/api', apiKey: '' });
  });

  it('ignores a key that comes without an address', () => {
    expect(hostedPairingFromLink({ key: 'abc' })).toEqual({
      address: '',
      apiKey: '',
    });
  });
});

describe('an address that gets the unencrypted-network warning', () => {
  it.each([
    '192.168.1.20',
    ' 10.0.0.2:8091 ',
    'http://my-mac.local:11434',
    'localhost:1234',
  ])('is %s, a computer on the own network', (address) => {
    expect(addressIsOnOwnNetwork(address)).toBe(true);
  });

  it.each(['openrouter.ai/api', 'https://api.example.com/v1', ''])(
    'is not %s',
    (address) => {
      expect(addressIsOnOwnNetwork(address)).toBe(false);
    }
  );
});
