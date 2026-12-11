import {
  createChatPreprocessor,
  createLLMRunner,
  parseTokenizerConfig,
} from 'react-native-executorch/llm';
import { LLMEngine } from '../utils/llmEngine';
import { writtenFiles } from '../__mocks__/expo-file-system';
import type { ToolSchema } from '../utils/tools/chatTools';
import type { LLMMessage } from '../types/llmMessage';

jest.mock('../modules/image-pixels', () => ({ decodeImageRgba: jest.fn() }));

const TOKENIZER_CONFIG = 'file:///documents/react-native-executorch/cfg.json';

const CALCULATE: ToolSchema = {
  name: 'calculate',
  description: 'Evaluate arithmetic.',
  parameters: {
    type: 'object',
    properties: { expression: { type: 'string' } },
    required: ['expression'],
  },
};

const makeRunner = () => {
  let pos = 0;
  return {
    modelPath: 'model.pte',
    tokenizerPath: 'tokenizer.json',
    modalities: [],
    dispose: jest.fn(),
    stop: jest.fn(),
    reset: jest.fn((target = 0) => {
      pos = target;
    }),
    getKVCacheState: jest.fn(() => ({
      pos,
      maxContextLen: 8192,
      remainingTokens: 8192 - pos,
      usageRatio: pos / 8192,
    })),
    prefill: jest.fn((prompt: string) => {
      pos += prompt.length;
      return { numTokens: prompt.length, durationMs: 1, tokensPerSecond: 1 };
    }),
    generate: jest.fn(() => ({
      numTokens: 4,
      durationMs: 1,
      tokensPerSecond: 1,
      prefill: { numTokens: 7, durationMs: 1, tokensPerSecond: 1 },
    })),
  };
};

const makePreprocessor = (name: string) => ({
  dispose: jest.fn(),
  clear: jest.fn(),
  process: jest.fn(
    (history: unknown[], lastK: number, options: { addGenPrompt: boolean }) =>
      options.addGenPrompt
        ? `${name}:gen`
        : `${name}:${history.length}-${lastK}`
  ),
  render: jest.fn(),
  buildPrompt: jest.fn(),
});

const QUESTION: LLMMessage[] = [
  { role: 'system', content: 'Be helpful.' },
  { role: 'user', content: 'What is 17*23?' },
];
const EXCHANGE: LLMMessage[] = [
  {
    role: 'assistant',
    content: '',
    toolCalls: [{ name: 'calculate', arguments: { expression: '17*23' } }],
  },
  { role: 'tool', content: '17*23 = 391', toolName: 'calculate' },
];

let runner: ReturnType<typeof makeRunner>;
let basePreprocessor: ReturnType<typeof makePreprocessor>;
let toolPreprocessor: ReturnType<typeof makePreprocessor>;

const loadEngine = async () => {
  runner = makeRunner();
  basePreprocessor = makePreprocessor('base');
  toolPreprocessor = makePreprocessor('tools');
  (createLLMRunner as jest.Mock).mockResolvedValueOnce(runner);
  (createChatPreprocessor as jest.Mock)
    .mockReturnValueOnce(basePreprocessor)
    .mockReturnValueOnce(toolPreprocessor);
  return LLMEngine.load(
    {
      modelSource: 'file:///documents/react-native-executorch/model.pte',
      tokenizerSource: 'file:///documents/react-native-executorch/tok.json',
      tokenizerConfigSource: TOKENIZER_CONFIG,
    },
    () => {}
  );
};

beforeEach(() => {
  jest.clearAllMocks();
  (createChatPreprocessor as jest.Mock).mockReset();
  writtenFiles.set(
    TOKENIZER_CONFIG,
    JSON.stringify({ chat_template: '{{ messages }}', eos_token: '<|im_end|>' })
  );
  (parseTokenizerConfig as jest.Mock).mockReturnValue({
    chatTemplate: '{{ messages }}',
    bosToken: '<|startoftext|>',
    eosToken: '<|im_end|>',
    stopTokens: ['<|im_end|>'],
  });
});

describe('LLMEngine with tools', () => {
  it('renders the turn through a template that lists the tools', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    expect(createChatPreprocessor).toHaveBeenLastCalledWith(
      expect.objectContaining({
        chatTemplate: '{{ messages }}',
        bosToken: '<|startoftext|>',
        tools: [
          expect.objectContaining({ type: 'function', function: CALCULATE }),
        ],
      })
    );
    expect(basePreprocessor.process).not.toHaveBeenCalled();
  });

  const prefilled = () => runner.prefill.mock.calls.map(([prompt]) => prompt);

  it('prefills the conversation one message at a time, then generates from the assistant header', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    expect(runner.reset).toHaveBeenCalledWith(0);
    expect(prefilled()).toEqual(['tools:1-1', 'tools:2-1']);
    expect(runner.generate).toHaveBeenCalledWith(
      'tools:gen',
      expect.any(Object),
      expect.any(Function)
    );
    expect(engine.getPromptTokensCount()).toBe(
      'tools:1-1'.length + 'tools:2-1'.length + 7
    );
    expect(engine.getReusedPromptTokensCount()).toBe(0);
  });

  it('prefills only the tool call and its result when the next round extends the same conversation', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    const endOfQuestion = 'tools:1-1'.length + 'tools:2-1'.length;
    runner.prefill.mockClear();

    await engine.generate([...QUESTION, ...EXCHANGE], { tools: [CALCULATE] });

    expect(runner.reset).toHaveBeenLastCalledWith(endOfQuestion);
    expect(engine.getReusedPromptTokensCount()).toBe(endOfQuestion);
    expect(prefilled()).toEqual(['tools:3-1', 'tools:4-1']);
    const [history] = toolPreprocessor.process.mock.calls.at(-1)!;
    expect(history.slice(2)).toEqual([
      {
        role: 'assistant',
        content: '',
        toolCalls: [
          {
            type: 'function',
            function: { name: 'calculate', arguments: { expression: '17*23' } },
          },
        ],
      },
      { role: 'tool', content: '17*23 = 391', name: 'calculate' },
    ]);
  });

  it('keeps the messages a new turn shares with the last one and prefills from the first that differs', async () => {
    const engine = await loadEngine();
    await engine.generate([...QUESTION, ...EXCHANGE], { tools: [CALCULATE] });
    const endOfSystem = 'tools:1-1'.length;
    runner.prefill.mockClear();

    await engine.generate(
      [
        QUESTION[0],
        { role: 'user', content: 'What is 17*23?' },
        { role: 'assistant', content: '391.' },
        { role: 'user', content: 'And 18*23?' },
      ],
      { tools: [CALCULATE] }
    );

    expect(runner.reset).toHaveBeenLastCalledWith(
      endOfSystem + 'tools:2-1'.length
    );
    expect(prefilled()).toEqual(['tools:3-1', 'tools:4-1']);
  });

  it('starts over when a plain generation ran in between', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    await engine.generate([{ role: 'user', content: 'Plan a search.' }]);
    runner.prefill.mockClear();

    await engine.generate([...QUESTION, ...EXCHANGE], { tools: [CALCULATE] });

    expect(runner.reset).toHaveBeenLastCalledWith(0);
    expect(prefilled()).toEqual([
      'tools:1-1',
      'tools:2-1',
      'tools:3-1',
      'tools:4-1',
    ]);
  });

  it('starts over when the first message changed', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    runner.prefill.mockClear();

    await engine.generate(
      [{ role: 'system', content: 'Other.' }, QUESTION[1], ...EXCHANGE],
      { tools: [CALCULATE] }
    );

    expect(runner.reset).toHaveBeenLastCalledWith(0);
    expect(prefilled()).toHaveLength(4);
  });

  it('primes the system turn with the tools so the next tool turn prefills only its own messages', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    await engine.generate([{ role: 'user', content: 'Plan a search.' }]);
    runner.prefill.mockClear();

    expect(await engine.primeToolPrefix(engine.toolPrefix()!)).toBe(
      'tools:1-1'.length
    );
    await engine.generate(QUESTION, { tools: [CALCULATE] });

    expect(runner.reset).toHaveBeenLastCalledWith('tools:1-1'.length);
    expect(prefilled()).toEqual(['tools:1-1', 'tools:2-1']);
  });

  it('does not prime again while the tool turn is still cached', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    runner.prefill.mockClear();
    expect(await engine.primeToolPrefix(engine.toolPrefix()!)).toBe(0);
    expect(runner.prefill).not.toHaveBeenCalled();
  });

  it('keeps no prime that stopped before the end of the prefix (S26: warm-up timeout cut it at 1024 tokens)', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    await engine.generate([{ role: 'user', content: 'Plan a search.' }]);
    runner.prefill.mockImplementationOnce((prompt: string) => ({
      numTokens: prompt.length,
      durationMs: 1,
      tokensPerSecond: 1,
    }));
    runner.prefill.mockClear();

    expect(await engine.primeToolPrefix(engine.toolPrefix()!)).toBe(0);
    await engine.generate(QUESTION, { tools: [CALCULATE] });

    expect(runner.reset).toHaveBeenLastCalledWith(0);
  });

  it('refuses to answer from a message prefill that stopped early', async () => {
    const engine = await loadEngine();
    runner.prefill.mockImplementationOnce((prompt: string) => ({
      numTokens: prompt.length,
      durationMs: 1,
      tokensPerSecond: 1,
    }));
    await expect(
      engine.generate(QUESTION, { tools: [CALCULATE] })
    ).rejects.toThrow('Prefill stopped before the end of a message');
    expect(runner.generate).not.toHaveBeenCalled();
  });

  it('keeps the plain path for a turn without tools', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION);
    expect(runner.reset).toHaveBeenCalledWith();
    expect(runner.prefill).not.toHaveBeenCalled();
    expect(basePreprocessor.process).toHaveBeenCalledWith(
      expect.any(Array),
      2,
      expect.objectContaining({ addGenPrompt: true })
    );
  });

  it('reuses one tool template for the same tools and frees it on delete', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    expect(createChatPreprocessor).toHaveBeenCalledTimes(2);
    engine.delete();
    expect(toolPreprocessor.dispose).toHaveBeenCalled();
  });

  it('ends a round at the end-of-message token Llama closes its calls with', async () => {
    const engine = await loadEngine();
    (runner.generate as jest.Mock).mockImplementationOnce(
      (_prompt: string, _config: unknown, onToken: (token: string) => void) => {
        ['{"name": "calculate"}', '<|eom_id|>', 'assistant'].forEach(onToken);
        return {
          numTokens: 3,
          durationMs: 1,
          tokensPerSecond: 1,
          prefill: { numTokens: 7, durationMs: 1, tokensPerSecond: 1 },
        };
      }
    );
    const response = await engine.generate(QUESTION, { tools: [CALCULATE] });
    expect(response).toBe('{"name": "calculate"}');
    expect(runner.stop).toHaveBeenCalled();
  });

  it('does not continue from a round that failed', async () => {
    const engine = await loadEngine();
    await engine.generate(QUESTION, { tools: [CALCULATE] });
    runner.generate.mockImplementationOnce(() => {
      throw new Error('native failure');
    });
    await expect(
      engine.generate([...QUESTION, ...EXCHANGE], { tools: [CALCULATE] })
    ).rejects.toThrow('native failure');
    runner.prefill.mockClear();

    await engine.generate([...QUESTION, ...EXCHANGE], { tools: [CALCULATE] });

    expect(runner.reset).toHaveBeenLastCalledWith(0);
  });
});
