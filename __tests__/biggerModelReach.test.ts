import { fetch } from 'expo/fetch';
import {
  BIGGER_MODEL_RETRY_AFTER_MS,
  HOSTED_STAYS_WARM_MS,
} from '../constants/hosted-models';
import {
  biggerModelIsOutOfReach,
  forgetWhichBiggerModelsAreOutOfReach,
  noteBiggerModelAnswered,
  noteBiggerModelOutOfReach,
  resetBiggerModelReach,
  warmUpBiggerModel,
} from '../utils/biggerModelReach';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('../utils/hostedCredentials', () => ({
  readHostedApiKey: jest.fn(async () => 'sk-home'),
}));

const fetchMock = fetch as unknown as jest.Mock;
const atHome = {
  id: 7,
  modelPath: 'hosted:http://192.168.1.20:11434/v1',
  tokenizerPath: 'big',
};
const onTheInternet = {
  id: 8,
  modelPath: 'hosted:https://openrouter.ai/api/v1',
  tokenizerPath: 'big',
};
const modelList = { ok: true, json: async () => ({ data: [{ id: 'big' }] }) };
const completion = { ok: true, json: async () => ({}) };

const requestsTo = (path: string) =>
  fetchMock.mock.calls.filter(([url]) => String(url).endsWith(path));

beforeEach(() => {
  jest.useFakeTimers();
  fetchMock.mockReset();
  resetBiggerModelReach();
});

afterEach(() => jest.useRealTimers());

describe('Remembering a bigger model that is out of reach', () => {
  it('skips the bigger model until the retry time has passed', () => {
    noteBiggerModelOutOfReach(atHome);
    expect(biggerModelIsOutOfReach(atHome)).toBe(true);
    jest.advanceTimersByTime(BIGGER_MODEL_RETRY_AFTER_MS);
    expect(biggerModelIsOutOfReach(atHome)).toBe(false);
  });

  it('tries the bigger model again as soon as it has answered', () => {
    noteBiggerModelOutOfReach(atHome);
    noteBiggerModelAnswered(atHome);
    expect(biggerModelIsOutOfReach(atHome)).toBe(false);
  });

  it('tries the bigger model again once the network has changed', () => {
    noteBiggerModelOutOfReach(atHome);
    forgetWhichBiggerModelsAreOutOfReach();
    expect(biggerModelIsOutOfReach(atHome)).toBe(false);
  });
});

describe('Warming up the bigger model', () => {
  it('asks a computer on the own network for one token so the model is in memory', async () => {
    fetchMock
      .mockResolvedValueOnce(modelList)
      .mockResolvedValueOnce(completion);
    await warmUpBiggerModel(atHome);
    const [[, request]] = requestsTo('/chat/completions');
    expect(JSON.parse(request.body)).toMatchObject({
      model: 'big',
      max_tokens: 1,
      stream: false,
    });
    expect(request.headers.Authorization).toBe('Bearer sk-home');
  });

  it('never spends a paid request on a model over the internet', async () => {
    await warmUpBiggerModel(onTheInternet);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('leaves a model alone while the server still holds it and its chat in memory', async () => {
    fetchMock.mockResolvedValue(completion).mockResolvedValueOnce(modelList);
    await warmUpBiggerModel(atHome);
    await warmUpBiggerModel(atHome);
    expect(requestsTo('/chat/completions')).toHaveLength(1);
    jest.advanceTimersByTime(HOSTED_STAYS_WARM_MS);
    fetchMock.mockResolvedValueOnce(modelList);
    await warmUpBiggerModel(atHome);
    expect(requestsTo('/chat/completions')).toHaveLength(2);
  });

  it('warms a model up again after the same computer has answered with another one', async () => {
    const otherAtHome = { ...atHome, id: 9, tokenizerPath: 'other' };
    fetchMock.mockImplementation(async (url: string) =>
      String(url).endsWith('/models') ? modelList : completion
    );
    await warmUpBiggerModel(atHome);
    noteBiggerModelAnswered(otherAtHome);
    await warmUpBiggerModel(atHome);
    expect(requestsTo('/chat/completions')).toHaveLength(2);
  });

  it('remembers the computer is out of reach when the warm-up cannot connect', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Network request failed'));
    await warmUpBiggerModel(atHome);
    expect(biggerModelIsOutOfReach(atHome)).toBe(true);
    expect(requestsTo('/chat/completions')).toHaveLength(0);
  });

  it('does not knock again on a computer it already knows is out of reach', async () => {
    noteBiggerModelOutOfReach(atHome);
    await warmUpBiggerModel(atHome);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps trusting a computer that answers but refuses the key', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401 });
    await warmUpBiggerModel(atHome);
    expect(biggerModelIsOutOfReach(atHome)).toBe(false);
  });
});
