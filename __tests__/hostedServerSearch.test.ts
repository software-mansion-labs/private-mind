import { fetch } from 'expo/fetch';
import {
  findHostedServer,
  hostedModelsMatching,
  HostedServerNotFound,
} from '../utils/hostedServerSearch';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

const fetchMock = fetch as unknown as jest.Mock;
const offering = (...ids: string[]) => ({
  ok: true,
  json: async () => ({ data: ids.map((id) => ({ id })) }),
});

beforeEach(() => fetchMock.mockReset());

it('finds the server on whichever usual port answers', async () => {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.startsWith('http://10.0.0.2:1234/')) return offering('big');
    throw new TypeError('Network request failed');
  });

  await expect(findHostedServer('10.0.0.2', null)).resolves.toEqual({
    baseUrl: 'http://10.0.0.2:1234/v1',
    modelIds: ['big'],
  });
});

it('reports a key the service refuses although its model list is public', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith('/key') ? { ok: false, status: 401 } : offering('big')
  );

  await expect(
    findHostedServer('openrouter.ai/api', 'sk-wrong')
  ).rejects.toMatchObject({ failure: 'keyRefused' });
  await expect(
    findHostedServer('openrouter.ai/api', null)
  ).rejects.toMatchObject({ failure: 'keyMissing' });
});

it('accepts a service that has no key check of its own', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith('/key') ? { ok: false, status: 404 } : offering('big')
  );

  await expect(
    findHostedServer('api.example.com', 'sk-any')
  ).resolves.toMatchObject({ modelIds: ['big'] });
});

it('sends the key and reports that the service refused it', async () => {
  fetchMock.mockResolvedValue({ ok: false, status: 401 });

  const search = findHostedServer('openrouter.ai/api', 'sk-wrong');

  await expect(search).rejects.toBeInstanceOf(HostedServerNotFound);
  await expect(search).rejects.toMatchObject({ failure: 'keyRefused' });
  expect(fetchMock).toHaveBeenCalledWith(
    'https://openrouter.ai/api/v1/models',
    expect.objectContaining({ headers: { Authorization: 'Bearer sk-wrong' } })
  );
});

it('reports an address nothing answers at as out of reach', async () => {
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));

  await expect(findHostedServer('10.0.0.2', null)).rejects.toMatchObject({
    failure: 'unreachable',
  });
});

it('narrows a long model list by any part of the id', () => {
  const ids = ['qwen/qwen3-32b', 'google/gemma-3', 'meta/llama-4'];
  expect(hostedModelsMatching(ids, ' GEMMA ')).toEqual(['google/gemma-3']);
  expect(hostedModelsMatching(ids, '')).toEqual(ids);
});

it('says a key is needed when a home server refuses a request without one', async () => {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.startsWith('http://10.0.0.2:8080/'))
      return { ok: false, status: 401 };
    throw new TypeError('Network request failed');
  });

  await expect(findHostedServer('10.0.0.2', null)).rejects.toMatchObject({
    failure: 'keyMissing',
  });
});
