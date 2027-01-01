import {
  forgetHostedApiKeyNoModelUses,
  readHostedApiKey,
  saveHostedApiKey,
} from '../utils/hostedCredentials';
import { hostedModelRecord } from '../utils/hostedModel';

const SERVICE = 'https://openrouter.ai/api/v1';
const small = hostedModelRecord(SERVICE, 'org/small');
const big = hostedModelRecord(SERVICE, 'org/big');

it('keeps a key per server and drops it when the field is cleared', async () => {
  await saveHostedApiKey(SERVICE, ' sk-one ');
  expect(await readHostedApiKey(SERVICE)).toBe('sk-one');
  expect(await readHostedApiKey('http://10.0.0.2:8080/v1')).toBeNull();

  await saveHostedApiKey(SERVICE, '');
  expect(await readHostedApiKey(SERVICE)).toBeNull();
});

it('forgets a key only when the last model using its server is removed', async () => {
  await saveHostedApiKey(SERVICE, 'sk-one');

  await forgetHostedApiKeyNoModelUses(small, [big]);
  expect(await readHostedApiKey(SERVICE)).toBe('sk-one');

  await forgetHostedApiKeyNoModelUses(big, []);
  expect(await readHostedApiKey(SERVICE)).toBeNull();
});
