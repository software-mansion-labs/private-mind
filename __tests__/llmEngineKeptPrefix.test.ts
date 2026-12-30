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
      numTokens: 1,
      durationMs: 1,
      tokensPerSecond: 1,
      prefill: { numTokens: 5, durationMs: 1, tokensPerSecond: 1 },
    })),
  };
};

const makePreprocessor = (name: string) => ({
  dispose: jest.fn(),
  clear: jest.fn(),
  process: jest.fn(
    (history: unknown[], lastK: number, options: { addGenPrompt: boolean }) =>
      `${name}:${lastK} of ${history.length}${options.addGenPrompt ? '+gen' : ''}`
  ),
  render: jest.fn(),
  buildPrompt: jest.fn(),
});

const PREFIX: LLMMessage[] = [
  { role: 'system', content: 'Sort messages.' },
  { role: 'user', content: 'Message: hi' },
  { role: 'assistant', content: 'EASY' },
];
const PREFIX_PROMPT = 'base:3 of 3';
const asked = (question: string): LLMMessage[] => [
  ...PREFIX,
  { role: 'user', content: `Message: ${question}` },
];
const keepingThePrefix = { keptPrefixLength: PREFIX.length };

let runner: ReturnType<typeof makeRunner>;
let basePreprocessor: ReturnType<typeof makePreprocessor>;

const loadEngine = async () => {
  runner = makeRunner();
  basePreprocessor = makePreprocessor('base');
  (createLLMRunner as jest.Mock).mockResolvedValueOnce(runner);
  (createChatPreprocessor as jest.Mock)
    .mockReturnValueOnce(basePreprocessor)
    .mockReturnValueOnce(makePreprocessor('tools'));
  return LLMEngine.load(
    {
      modelSource: 'file:///documents/react-native-executorch/model.pte',
      tokenizerSource: 'file:///documents/react-native-executorch/tok.json',
      tokenizerConfigSource: TOKENIZER_CONFIG,
    },
    () => {}
  );
};

const prefilled = () => runner.prefill.mock.calls.map(([prompt]) => prompt);
const generatedFrom = () =>
  (runner.generate.mock.calls as unknown as [string][]).map(
    ([prompt]) => prompt
  );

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

describe('LLMEngine keeping a prompt prefix between generations', () => {
  it('reads the prefix once, then generates from the messages after it', async () => {
    const engine = await loadEngine();
    await engine.generate(asked('prove it'), keepingThePrefix);

    expect(runner.reset).toHaveBeenLastCalledWith(0);
    expect(prefilled()).toEqual([PREFIX_PROMPT]);
    expect(generatedFrom()).toEqual(['base:1 of 4+gen']);
    expect(engine.getPromptTokensCount()).toBe(PREFIX_PROMPT.length + 5);
    expect(engine.getReusedPromptTokensCount()).toBe(0);
  });

  it('rewinds to the end of the prefix for the next question instead of reading it again', async () => {
    const engine = await loadEngine();
    await engine.generate(asked('prove it'), keepingThePrefix);
    runner.prefill.mockClear();

    await engine.generate(asked('what is 2+2'), keepingThePrefix);

    expect(runner.reset).toHaveBeenLastCalledWith(PREFIX_PROMPT.length);
    expect(runner.prefill).not.toHaveBeenCalled();
    expect(engine.getReusedPromptTokensCount()).toBe(PREFIX_PROMPT.length);
  });

  it('continues a longer conversation from the same prefix', async () => {
    const engine = await loadEngine();
    await engine.generate(asked('prove it'), keepingThePrefix);
    runner.prefill.mockClear();

    await engine.generate(
      [
        ...asked('prove it'),
        { role: 'assistant', content: 'HARD' },
        { role: 'user', content: 'Personal?' },
      ],
      keepingThePrefix
    );

    expect(runner.prefill).not.toHaveBeenCalled();
    expect(generatedFrom().at(-1)).toBe('base:3 of 6+gen');
  });

  it('reads the prefix again after a chat turn took the model memory', async () => {
    const engine = await loadEngine();
    await engine.generate(asked('prove it'), keepingThePrefix);
    await engine.generate([{ role: 'user', content: 'Tell me a story.' }]);
    runner.prefill.mockClear();

    await engine.generate(asked('what is 2+2'), keepingThePrefix);

    expect(prefilled()).toEqual([PREFIX_PROMPT]);
    expect(engine.getReusedPromptTokensCount()).toBe(0);
  });

  it('reads the prefix again after a turn with tools', async () => {
    const engine = await loadEngine();
    await engine.generate(asked('prove it'), keepingThePrefix);
    await engine.generate([{ role: 'user', content: 'What is 17*23?' }], {
      tools: [CALCULATE],
    });
    runner.prefill.mockClear();

    await engine.generate(asked('what is 2+2'), keepingThePrefix);

    expect(prefilled()).toEqual([PREFIX_PROMPT]);
  });

  it('reads a different prefix from the start', async () => {
    const engine = await loadEngine();
    await engine.generate(asked('prove it'), keepingThePrefix);
    runner.prefill.mockClear();

    await engine.generate(
      [
        { role: 'system', content: 'Sort differently.' },
        { role: 'user', content: 'Message: hi' },
      ],
      { keptPrefixLength: 1 }
    );

    expect(runner.reset).toHaveBeenLastCalledWith(0);
    expect(prefilled()).toEqual(['base:1 of 1']);
  });

  it('reads the prefix again when thinking is switched the other way', async () => {
    const engine = await loadEngine();
    engine.setChatTemplateFlags({ enable_thinking: false });
    await engine.generate(asked('prove it'), keepingThePrefix);
    runner.prefill.mockClear();

    engine.setChatTemplateFlags({ enable_thinking: true });
    await engine.generate(asked('what is 2+2'), keepingThePrefix);

    expect(prefilled()).toEqual([PREFIX_PROMPT]);
  });

  it('primes the prefix ahead of the first question', async () => {
    const engine = await loadEngine();

    expect(await engine.primeKeptPrefix(PREFIX)).toBe(PREFIX_PROMPT.length);
    runner.prefill.mockClear();
    await engine.generate(asked('prove it'), keepingThePrefix);

    expect(runner.prefill).not.toHaveBeenCalled();
    expect(engine.getReusedPromptTokensCount()).toBe(PREFIX_PROMPT.length);
  });

  it('does not prime again while the prefix is still kept', async () => {
    const engine = await loadEngine();
    await engine.primeKeptPrefix(PREFIX);
    runner.prefill.mockClear();

    expect(await engine.primeKeptPrefix(PREFIX)).toBe(0);
    expect(runner.prefill).not.toHaveBeenCalled();
  });

  it('keeps no prefix whose reading stopped early', async () => {
    const engine = await loadEngine();
    runner.prefill.mockImplementationOnce((prompt: string) => ({
      numTokens: prompt.length,
      durationMs: 1,
      tokensPerSecond: 1,
    }));

    await expect(engine.primeKeptPrefix(PREFIX)).rejects.toThrow();
    runner.prefill.mockClear();
    await engine.generate(asked('prove it'), keepingThePrefix);

    expect(prefilled()).toEqual([PREFIX_PROMPT]);
  });

  it('keeps no prefix after a generation that failed', async () => {
    const engine = await loadEngine();
    runner.generate.mockImplementationOnce(() => {
      throw new Error('runner failed');
    });

    await expect(
      engine.generate(asked('prove it'), keepingThePrefix)
    ).rejects.toThrow();
    runner.prefill.mockClear();
    await engine.generate(asked('prove it'), keepingThePrefix);

    expect(prefilled()).toEqual([PREFIX_PROMPT]);
  });
});
