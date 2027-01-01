import { fetch } from 'expo/fetch';
import {
  HOSTED_FIRST_TOKEN_TIMEOUT_MS,
  HOSTED_OWN_NETWORK_SILENCE_TIMEOUT_MS,
  HOSTED_SILENCE_TIMEOUT_MS,
} from '../constants/hosted-models';
import {
  HostedLLMEngine,
  listHostedModels,
  withLateSystemTurnsFolded,
} from '../utils/hostedLLMEngine';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

const fetchMock = fetch as unknown as jest.Mock;
const source = {
  baseUrl: 'http://10.0.0.2:8080/v1',
  remoteModelId: 'big',
  answersBeforeAsked: true,
};
const modelList = { ok: true, json: async () => ({ data: [{ id: 'big' }] }) };

const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'utf8'));
const delta = (content: string) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;

const streamOf = (chunks: Uint8Array[]) => {
  const queue = [...chunks];
  return {
    ok: true,
    body: {
      getReader: () => ({
        read: async () =>
          queue.length > 0
            ? { done: false, value: queue.shift() }
            : { done: true, value: undefined },
      }),
    },
  };
};

const loadEngine = async (onToken: (token: string) => void = () => {}) => {
  fetchMock.mockResolvedValueOnce(modelList);
  return HostedLLMEngine.load(source, onToken);
};

const question = [{ role: 'user' as const, content: 'hi' }];

beforeEach(() => fetchMock.mockReset());

it('refuses to load a model the server does not offer', async () => {
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ data: [{ id: 'other' }] }),
  });
  await expect(HostedLLMEngine.load(source, () => {})).rejects.toThrow();
});

it('streams tokens and reports usage when events and characters are split across packets', async () => {
  const tokens: string[] = [];
  const engine = await loadEngine((token) => tokens.push(token));
  const wire = bytes(
    `${delta('Zażółć')}${delta(' gęślą')}data: {"choices":[],"usage":{"prompt_tokens":7,"completion_tokens":5,"prompt_tokens_details":{"cached_tokens":3}}}\n\ndata: [DONE]\n\n`
  );
  fetchMock.mockResolvedValueOnce(
    streamOf(Array.from(wire, (byte) => Uint8Array.of(byte)))
  );

  await expect(engine.generate(question)).resolves.toBe('Zażółć gęślą');
  expect(tokens).toEqual(['Zażółć', ' gęślą']);
  expect(engine.getPromptTokensCount()).toBe(7);
  expect(engine.getGeneratedTokenCount()).toBe(5);
  expect(engine.getReusedPromptTokensCount()).toBe(3);
});

it('sends the prompt, the limits and the template flags the store configured', async () => {
  const engine = await loadEngine();
  engine.configure({
    generationConfig: { temperature: 0.8, topP: 0.9, repetitionPenalty: 1 },
  });
  engine.setChatTemplateFlags({ enable_thinking: false });
  fetchMock.mockResolvedValueOnce(streamOf([bytes('data: [DONE]\n\n')]));
  await engine.generate(question, { maxNewTokens: 99 });

  const [url, request] = fetchMock.mock.calls[1];
  expect(url).toBe('http://10.0.0.2:8080/v1/chat/completions');
  expect(JSON.parse(request.body)).toEqual({
    model: 'big',
    messages: question,
    stream: true,
    stream_options: { include_usage: true },
    max_tokens: 99,
    temperature: 0.8,
    top_p: 0.9,
    chat_template_kwargs: { enable_thinking: false },
  });
});

it('returns the partial answer when the user stops it', async () => {
  const engine = await loadEngine(() => engine.interrupt());
  fetchMock.mockResolvedValueOnce(
    streamOf([bytes(delta('one') + delta('two')), bytes(delta('three'))])
  );
  await expect(engine.generate(question)).resolves.toBe('one');
});

it('fails the turn when the Mac disappears mid-answer', async () => {
  const engine = await loadEngine();
  fetchMock.mockResolvedValueOnce(streamOf([bytes(delta('one'))]));
  await expect(engine.generate(question)).rejects.toThrow('closed mid-answer');
});

describe('when the Mac goes silent without closing the connection', () => {
  const silentAfter =
    (chunks: Uint8Array[]) => (_url: string, init: { signal: AbortSignal }) => {
      const queue = [...chunks];
      return Promise.resolve({
        ok: true,
        body: {
          getReader: () => ({
            read: () =>
              queue.length > 0
                ? Promise.resolve({ done: false, value: queue.shift() })
                : new Promise((_resolve, reject) =>
                    init.signal.addEventListener('abort', () =>
                      reject(new Error('aborted'))
                    )
                  ),
          }),
        },
      });
    };

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('hands a started answer back after the shorter silence limit of the own network', async () => {
    const engine = await loadEngine();
    fetchMock.mockImplementationOnce(silentAfter([bytes(delta('one'))]));
    const settled = jest.fn();
    engine.generate(question).catch(settled);
    await jest.advanceTimersByTimeAsync(
      HOSTED_OWN_NETWORK_SILENCE_TIMEOUT_MS - 1
    );
    expect(settled).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith(
      expect.objectContaining({ failure: 'wentSilent' })
    );
  });

  it('rides out a pause shorter than the own-network silence limit', async () => {
    const engine = await loadEngine();
    let release: (value: unknown) => void = () => {};
    const steps = [
      async () => ({ done: false, value: bytes(delta('one')) }),
      () => new Promise((resolve) => (release = resolve)),
    ];
    fetchMock.mockResolvedValueOnce({
      ok: true,
      body: { getReader: () => ({ read: () => steps.shift()?.() }) },
    });
    const answer = engine.generate(question);
    await jest.advanceTimersByTimeAsync(
      HOSTED_OWN_NETWORK_SILENCE_TIMEOUT_MS - 1
    );
    release({ done: false, value: bytes(delta(' two') + 'data: [DONE]\n\n') });
    await expect(answer).resolves.toBe('one two');
  });

  it('gives a model reached over the internet the longer silence limit', async () => {
    const engine = await HostedLLMEngine.load(
      {
        ...source,
        baseUrl: 'https://example.com/v1',
        answersBeforeAsked: false,
      },
      () => {}
    );
    fetchMock.mockImplementationOnce(silentAfter([bytes(delta('one'))]));
    const settled = jest.fn();
    engine.generate(question).catch(settled);
    await jest.advanceTimersByTimeAsync(HOSTED_SILENCE_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith(
      expect.objectContaining({ failure: 'wentSilent' })
    );
  });

  it('leaves a large model longer to load before the first token', async () => {
    const engine = await loadEngine();
    fetchMock.mockImplementationOnce(silentAfter([]));
    const settled = jest.fn();
    engine.generate(question).catch(settled);
    await jest.advanceTimersByTimeAsync(HOSTED_FIRST_TOKEN_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledTimes(1);
  });
});

it('sends the API key with the model list and the question', async () => {
  fetchMock.mockResolvedValueOnce(modelList);
  const engine = await HostedLLMEngine.load(
    { ...source, apiKey: 'sk-secret' },
    () => {}
  );
  fetchMock.mockResolvedValueOnce(
    streamOf([bytes(delta('ok')), bytes('data: [DONE]\n\n')])
  );

  await engine.generate(question);

  for (const [, request] of fetchMock.mock.calls) {
    expect(request.headers).toMatchObject({
      Authorization: 'Bearer sk-secret',
    });
  }
});

it.each([
  [401, 'keyRefused'],
  [402, 'outOfCredit'],
  [429, 'busy'],
])('reads a %i from the server as %s', async (status, failure) => {
  const engine = await loadEngine();
  fetchMock.mockResolvedValueOnce({ ok: false, status });

  await expect(engine.generate(question)).rejects.toMatchObject({ failure });
});

it('keeps waiting while the model is still reasoning before it answers', async () => {
  jest.useFakeTimers();
  try {
    const reasoning = `data: ${JSON.stringify({
      choices: [{ delta: { content: '', reasoning: 'hm' } }],
    })}\n\n`;
    const engine = await loadEngine();
    let release: (value: unknown) => void = () => {};
    const steps = [
      async () => ({ done: false, value: bytes(reasoning) }),
      () => new Promise((resolve) => (release = resolve)),
    ];
    fetchMock.mockResolvedValueOnce({
      ok: true,
      body: { getReader: () => ({ read: () => steps.shift()?.() }) },
    });

    const answer = engine.generate(question);
    await jest.advanceTimersByTimeAsync(
      HOSTED_OWN_NETWORK_SILENCE_TIMEOUT_MS - 1
    );
    release({
      done: false,
      value: bytes(delta('done') + 'data: [DONE]\n\n'),
    });

    await expect(answer).resolves.toBe('done');
  } finally {
    jest.useRealTimers();
  }
});

it('does not download a service catalogue just to start a chat', async () => {
  await HostedLLMEngine.load(
    { baseUrl: 'https://openrouter.ai/api/v1', remoteModelId: 'big' },
    () => {}
  );

  expect(fetchMock).not.toHaveBeenCalled();
});

it('lists only models that write text', async () => {
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      data: [
        { id: 'chat', architecture: { output_modalities: ['text'] } },
        { id: 'music', architecture: { output_modalities: ['audio'] } },
        { id: 'plain' },
      ],
    }),
  });

  await expect(listHostedModels('https://x.example/v1')).resolves.toEqual([
    'chat',
    'plain',
  ]);
});

it('does not count hidden reasoning tokens as the answer it streamed', async () => {
  const chunk = (body: object) => `data: ${JSON.stringify(body)}\n\n`;
  const engine = await loadEngine();
  fetchMock.mockResolvedValueOnce(
    streamOf([
      bytes(chunk({ choices: [{ delta: { content: '', reasoning: 'hm' } }] })),
      bytes(delta('366') + delta(' days')),
      bytes(chunk({ choices: [], usage: { completion_tokens: 900 } })),
      bytes('data: [DONE]\n\n'),
    ])
  );

  await engine.generate(question);

  expect(engine.getGeneratedTokenCount()).toBe(2);
});

it('reports reasoning until the first word of the answer arrives', async () => {
  const chunk = (body: object) => `data: ${JSON.stringify(body)}\n\n`;
  const reasoningStates: boolean[] = [];
  fetchMock.mockResolvedValueOnce(modelList);
  const engine = await HostedLLMEngine.load(
    source,
    () => {},
    (isReasoning) => reasoningStates.push(isReasoning)
  );
  fetchMock.mockResolvedValueOnce(
    streamOf([
      bytes(chunk({ choices: [{ delta: { reasoning_content: 'hm' } }] })),
      bytes(chunk({ choices: [{ delta: { reasoning_content: 'ok' } }] })),
      bytes(delta('366')),
      bytes('data: [DONE]\n\n'),
    ])
  );

  await engine.generate(question);

  expect(reasoningStates.slice(0, 2)).toEqual([true, false]);
  expect(reasoningStates.at(-1)).toBe(false);
});

describe('System turns after the first message', () => {
  it('folds the answer-language note into the question, because strict chat templates refuse a late system turn', () => {
    expect(
      withLateSystemTurnsFolded([
        { role: 'system', content: 'You are helpful.' },
        { role: 'user', content: 'Why is the sky blue?' },
        { role: 'system', content: '(Answer in German.)' },
      ])
    ).toEqual([
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'Why is the sky blue?\n\n(Answer in German.)' },
    ]);
  });

  it('sends a late system turn as a user turn when no question precedes it', () => {
    expect(
      withLateSystemTurnsFolded([
        { role: 'system', content: 'You are helpful.' },
        { role: 'assistant', content: 'Hello!' },
        { role: 'system', content: '(Answer in German.)' },
      ]).at(-1)
    ).toEqual({ role: 'user', content: '(Answer in German.)' });
  });

  it('leaves a conversation without late system turns as it is', () => {
    const conversation = [
      { role: 'system' as const, content: 'You are helpful.' },
      { role: 'user' as const, content: 'hi' },
    ];
    expect(withLateSystemTurnsFolded(conversation)).toEqual(conversation);
  });
});
