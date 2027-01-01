import { File } from 'expo-file-system';
import { wrapAsync } from 'react-native-executorch';
import {
  createChatPreprocessor,
  parseTokenizerConfig,
  type ChatMediaInput,
  type ChatMessage,
  type ChatPreprocessor,
  type LLMGenerationConfig,
  type LLMGenerationStats,
  type LLMMediaPreprocessorConfig,
  type LLMRunner,
  type Modality,
  type Prompt,
} from 'react-native-executorch/llm';
import type { LLMMessage as ExecutorchMessage } from '../types/llmMessage';
import type { ToolSchema } from './tools/chatTools';
import { scheduleOnRN } from 'react-native-worklets';
import { decodeImageRgba } from '../modules/image-pixels';
import { toLocalPath } from './localPath';
import { refuseOnUnsupportedCpu } from './cpuSupport';
import { createLLMRunner } from './gatedExecutorch';

export interface LLMEngineSources {
  modelSource: string;
  tokenizerSource: string;
  tokenizerConfigSource: string;
  vision?: boolean;
}

export interface LLMEngineGenerationConfig {
  temperature?: number;
  topP?: number;
  topp?: number;
  minP?: number;
  repetitionPenalty?: number;
  stallPassMs?: number;
  stallPassCount?: number;
}

type TokenizerConfigJson = Record<string, unknown>;

type StallWatch = { passMs: number; passCount: number };

type TurnOptions = {
  config: LLMGenerationConfig;
  stopTokens: readonly string[];
  stall: StallWatch;
  onToken: (token: string) => void;
};

type TurnResult = {
  response: string;
  stats: LLMGenerationStats;
  stalled: boolean;
};

const WIDE_TOP_K = 1000;
const DEFAULT_STALL_PASS_COUNT = 2;
const NO_STALL_WATCH: StallWatch = { passMs: 0, passCount: 1 };

const END_OF_MESSAGE_TOKENS = ['<|eom_id|>'];

const LFM_IMAGE_SHAPE = [1, 3, 512, 512] as const;
const GEMMA_IMAGE_SHAPE = [1, 3, 448, 640] as const;

const generateTurnWorklet = (
  runner: LLMRunner,
  prompt: Prompt,
  options: TurnOptions
): TurnResult => {
  'worklet';
  const { config, stopTokens, stall, onToken } = options;
  let response = '';
  let stalled = false;
  let ended = false;
  let slowPasses = 0;
  let lastPassAt = 0;

  const stats = runner.generate(prompt, config, (token) => {
    if (ended) return;
    const now = Date.now();
    if (stall.passMs > 0 && lastPassAt > 0) {
      slowPasses = now - lastPassAt >= stall.passMs ? slowPasses + 1 : 0;
      if (slowPasses >= stall.passCount) {
        stalled = true;
        runner.stop();
      }
    }
    lastPassAt = now;
    if (stopTokens.includes(token)) {
      ended = true;
      runner.stop();
      return;
    }
    response += token;
    scheduleOnRN(onToken, token);
  });

  return { response, stats, stalled };
};

type TurnOnWorkletRuntime = (
  runner: LLMRunner,
  prompt: Prompt,
  options: TurnOptions
) => Promise<TurnResult>;

let turnOnWorkletRuntime: TurnOnWorkletRuntime | null = null;

const generateTurn: TurnOnWorkletRuntime = (runner, prompt, options) => {
  turnOnWorkletRuntime ??= wrapAsync(generateTurnWorklet);
  return turnOnWorkletRuntime(runner, prompt, options);
};

const prefillTurnWorklet = (runner: LLMRunner, prompt: Prompt) => {
  'worklet';
  return runner.prefill(prompt);
};

type PrefillOnWorkletRuntime = (
  runner: LLMRunner,
  prompt: Prompt
) => Promise<ReturnType<typeof prefillTurnWorklet>>;

let prefillOnWorkletRuntime: PrefillOnWorkletRuntime | null = null;

const prefillTurn: PrefillOnWorkletRuntime = (runner, prompt) => {
  prefillOnWorkletRuntime ??= wrapAsync(prefillTurnWorklet);
  return prefillOnWorkletRuntime(runner, prompt);
};

interface TemplateParts {
  chatTemplate: string;
  bosToken?: string;
  eosToken?: string;
}

export interface ToolPrefix {
  system: ExecutorchMessage;
  tools: ToolSchema[];
  enableThinking?: boolean;
}

interface ToolSession {
  key: string;
  history: ChatMessage[];
  messageEnds: number[];
}

interface KeptPrefix {
  history: ChatMessage[];
  enableThinking: boolean | undefined;
  tokens: number;
}

const toolDefinitionsOf = (tools: ToolSchema[]) =>
  tools.map((tool) => ({
    type: 'function',
    function: tool,
    execute: () => '',
  }));

export const sharedMessagePrefix = (
  committed: readonly ChatMessage[],
  history: readonly ChatMessage[]
): number => {
  let shared = 0;
  while (
    shared < committed.length &&
    shared < history.length &&
    JSON.stringify(committed[shared]) === JSON.stringify(history[shared])
  ) {
    shared += 1;
  }
  return shared;
};

const toToolChatMessage = (message: ExecutorchMessage): ChatMessage => {
  if (message.role === 'tool') {
    return {
      role: 'tool',
      content: message.content,
      ...(message.toolName && { name: message.toolName }),
    };
  }
  if (message.role === 'assistant' && message.toolCalls?.length) {
    return {
      role: 'assistant',
      content: message.content,
      toolCalls: message.toolCalls.map((call) => ({
        type: 'function',
        function: { name: call.name, arguments: call.arguments },
      })),
    };
  }
  return {
    role: message.role,
    content: textOf(message.content),
  } as ChatMessage;
};

const tokenString = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value;
  const content = (value as { content?: unknown } | null)?.content;
  return typeof content === 'string' ? content : undefined;
};

const firstToken = (config: TokenizerConfigJson, keys: string[]) =>
  keys.map((key) => tokenString(config[key])).find(Boolean);

export const visionPreprocessorFor = (
  config: TokenizerConfigJson
): LLMMediaPreprocessorConfig | undefined => {
  const start = firstToken(config, [
    'image_start_token',
    'vision_start_token',
    'boi_token',
  ]);
  const end = firstToken(config, [
    'image_end_token',
    'vision_end_token',
    'eoi_token',
  ]);
  if (!start || !end) return undefined;
  const audioStart = tokenString(config.boa_token);
  const audioEnd = tokenString(config.eoa_token);
  const isGemma = Boolean(tokenString(config.boi_token));
  return {
    image: {
      visionToken: { start, end },
      targetShape: isGemma ? GEMMA_IMAGE_SHAPE : LFM_IMAGE_SHAPE,
      preprocessorOpts: {
        resizeMode: 'letterbox',
        interpolation: 'linear',
        normalizeOpts: { alpha: 1.0, beta: 0.0 },
      },
    },
    ...(audioStart &&
      audioEnd && {
        audio: { audioToken: { start: audioStart, end: audioEnd } },
      }),
  };
};

export const modalitiesFor = (
  preprocessor: LLMMediaPreprocessorConfig | undefined
): Modality[] | undefined => {
  if (!preprocessor?.image) return undefined;
  return preprocessor.audio ? ['image', 'audio'] : ['image'];
};

const imageSideFor = (preprocessor: LLMMediaPreprocessorConfig | undefined) =>
  Math.max(...(preprocessor?.image?.targetShape.slice(-2) ?? [512]));

export const toSamplingConfig = (
  config: LLMEngineGenerationConfig
): LLMGenerationConfig => ({
  topK: WIDE_TOP_K,
  ...(config.temperature !== undefined && { temperature: config.temperature }),
  ...((config.topP ?? config.topp) !== undefined && {
    topP: config.topP ?? config.topp,
  }),
  ...(config.minP !== undefined && { minP: config.minP }),
  ...(config.repetitionPenalty !== undefined && {
    repetitionPenalty: config.repetitionPenalty,
  }),
});

export const toStallWatch = (config: LLMEngineGenerationConfig): StallWatch =>
  config.stallPassMs && config.stallPassMs > 0
    ? {
        passMs: config.stallPassMs,
        passCount: Math.max(
          1,
          config.stallPassCount ?? DEFAULT_STALL_PASS_COUNT
        ),
      }
    : NO_STALL_WATCH;

const textOf = (content: unknown): string => {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) =>
      typeof part === 'string'
        ? part
        : typeof part?.text === 'string'
          ? part.text
          : ''
    )
    .join('');
};

const enableThinkingFrom = (flags: Record<string, unknown>) =>
  typeof flags.enable_thinking === 'boolean'
    ? flags.enable_thinking
    : undefined;

export class LLMEngine {
  private sampling: LLMGenerationConfig = { topK: WIDE_TOP_K };
  private stall: StallWatch = NO_STALL_WATCH;
  private templateFlags: Record<string, unknown> = {};
  private generatedTokens = 0;
  private promptTokens = 0;
  private reusedPromptTokens = 0;
  private stalled = false;
  private disposed = false;
  private toolPreprocessor: {
    key: string;
    preprocessor: ChatPreprocessor;
  } | null = null;
  private toolSession: ToolSession | null = null;
  private keptPrefix: KeptPrefix | null = null;
  private lastToolPrefix: ToolPrefix | null = null;

  private constructor(
    private readonly runner: LLMRunner,
    private readonly preprocessor: ChatPreprocessor,
    private readonly templateParts: TemplateParts,
    private readonly stopTokens: readonly string[],
    private readonly imageSide: number | null,
    private readonly onToken: (token: string) => void
  ) {}

  static async load(
    sources: LLMEngineSources,
    onToken: (token: string) => void
  ): Promise<LLMEngine> {
    await refuseOnUnsupportedCpu();
    const tokenizerConfigJson = JSON.parse(
      await new File(sources.tokenizerConfigSource).text()
    ) as TokenizerConfigJson;
    const { chatTemplate, bosToken, eosToken, stopTokens } =
      parseTokenizerConfig(tokenizerConfigJson);
    const preprocessorConfig = sources.vision
      ? visionPreprocessorFor(tokenizerConfigJson)
      : undefined;
    const modalities = modalitiesFor(preprocessorConfig);
    const runner = await createLLMRunner(
      toLocalPath(sources.modelSource),
      toLocalPath(sources.tokenizerSource),
      modalities
    );
    const preprocessor = createChatPreprocessor({
      chatTemplate,
      bosToken,
      eosToken,
      modalities,
      preprocessorConfig,
    });
    return new LLMEngine(
      runner,
      preprocessor,
      { chatTemplate, bosToken, eosToken },
      [...new Set([...stopTokens, ...END_OF_MESSAGE_TOKENS])],
      preprocessorConfig ? imageSideFor(preprocessorConfig) : null,
      onToken
    );
  }

  configure({
    generationConfig,
  }: {
    generationConfig?: LLMEngineGenerationConfig;
  }): void {
    if (!generationConfig) return;
    this.sampling = { ...this.sampling, ...toSamplingConfig(generationConfig) };
    this.stall = toStallWatch(generationConfig);
  }

  setChatTemplateFlags(flags: Record<string, unknown>): void {
    this.templateFlags = { ...flags };
  }

  async generate(
    messages: ExecutorchMessage[],
    {
      maxNewTokens,
      tools,
      keptPrefixLength,
    }: {
      maxNewTokens?: number;
      tools?: ToolSchema[];
      keptPrefixLength?: number;
    } = {}
  ): Promise<string> {
    this.generatedTokens = 0;
    this.promptTokens = 0;
    this.reusedPromptTokens = 0;
    this.stalled = false;
    if (keptPrefixLength) {
      return this.generateAfterKeptPrefix(
        messages,
        keptPrefixLength,
        maxNewTokens
      );
    }
    this.keptPrefix = null;
    if (tools?.length && !messages.some((message) => message.mediaPath)) {
      return this.generateWithTools(messages, tools, maxNewTokens);
    }
    this.toolSession = null;
    const history = await Promise.all(
      messages.map((message) => this.toChatMessage(message))
    );
    const prompt = this.preprocessor.process(history, history.length, {
      addGenPrompt: true,
      enableThinking: enableThinkingFrom(this.templateFlags),
    });
    const countToken = (token: string) => {
      this.generatedTokens += 1;
      this.onToken(token);
    };
    try {
      this.runner.reset();
      const { response, stats, stalled } = await generateTurn(
        this.runner,
        prompt,
        {
          config: maxNewTokens
            ? { ...this.sampling, maxNewTokens }
            : this.sampling,
          stopTokens: this.stopTokens,
          stall: this.stall,
          onToken: countToken,
        }
      );
      this.generatedTokens = stats.numTokens;
      this.promptTokens = stats.prefill.numTokens;
      this.stalled = stalled;
      return response;
    } finally {
      this.preprocessor.clear();
    }
  }

  private toolPreprocessorFor(tools: ToolSchema[]): {
    key: string;
    preprocessor: ChatPreprocessor;
  } {
    const key = JSON.stringify(tools);
    if (this.toolPreprocessor?.key === key) return this.toolPreprocessor;
    this.toolPreprocessor?.preprocessor.dispose();
    this.toolSession = null;
    this.toolPreprocessor = {
      key,
      preprocessor: createChatPreprocessor({
        ...this.templateParts,
        tools: toolDefinitionsOf(tools),
      }),
    };
    return this.toolPreprocessor;
  }

  private async generateWithTools(
    messages: ExecutorchMessage[],
    tools: ToolSchema[],
    maxNewTokens?: number
  ): Promise<string> {
    const { key, preprocessor } = this.toolPreprocessorFor(tools);
    const history = messages.map(toToolChatMessage);
    const enableThinking = enableThinkingFrom(this.templateFlags);
    if (messages[0]?.role === 'system') {
      this.lastToolPrefix = { system: messages[0], tools, enableThinking };
    }
    const session = this.toolSession?.key === key ? this.toolSession : null;
    const kept = session ? sharedMessagePrefix(session.history, history) : 0;
    const messageEnds = session ? session.messageEnds.slice(0, kept) : [];
    this.toolSession = null;
    const countToken = (token: string) => {
      this.generatedTokens += 1;
      this.onToken(token);
    };
    try {
      this.runner.reset(messageEnds.at(-1) ?? 0);
      this.reusedPromptTokens = messageEnds.at(-1) ?? 0;
      let prefilledTokens = 0;
      for (let index = kept; index < history.length; index += 1) {
        const message = preprocessor.process(history.slice(0, index + 1), 1, {
          addGenPrompt: false,
          enableThinking,
        });
        const messageTokens =
          (await prefillTurn(this.runner, message))?.numTokens ?? 0;
        preprocessor.clear();
        const end = (messageEnds.at(-1) ?? 0) + messageTokens;
        if (this.runner.getKVCacheState().pos !== end) {
          throw new Error('Prefill stopped before the end of a message');
        }
        prefilledTokens += messageTokens;
        messageEnds.push(end);
      }
      const answerPrompt = preprocessor.process(history, 0, {
        addGenPrompt: true,
        enableThinking,
      });
      const { response, stats, stalled } = await generateTurn(
        this.runner,
        answerPrompt,
        {
          config: maxNewTokens
            ? { ...this.sampling, maxNewTokens }
            : this.sampling,
          stopTokens: this.stopTokens,
          stall: this.stall,
          onToken: countToken,
        }
      );
      this.toolSession = { key, history, messageEnds };
      this.generatedTokens = stats.numTokens;
      this.promptTokens = prefilledTokens + stats.prefill.numTokens;
      this.stalled = stalled;
      return response;
    } finally {
      preprocessor.clear();
    }
  }

  private async restoreKeptPrefix(
    lead: ChatMessage[]
  ): Promise<{ tokens: number; reused: boolean }> {
    const enableThinking = enableThinkingFrom(this.templateFlags);
    const kept = this.keptPrefix;
    this.toolSession = null;
    if (
      kept &&
      kept.enableThinking === enableThinking &&
      kept.history.length === lead.length &&
      sharedMessagePrefix(kept.history, lead) === lead.length
    ) {
      this.runner.reset(kept.tokens);
      return { tokens: kept.tokens, reused: true };
    }
    this.keptPrefix = null;
    this.runner.reset(0);
    try {
      const prompt = this.preprocessor.process(lead, lead.length, {
        addGenPrompt: false,
        enableThinking,
      });
      const tokens = (await prefillTurn(this.runner, prompt))?.numTokens ?? 0;
      if (tokens === 0 || this.runner.getKVCacheState().pos !== tokens) {
        throw new Error('Prefill stopped before the end of the kept prefix');
      }
      this.keptPrefix = { history: lead, enableThinking, tokens };
      return { tokens, reused: false };
    } finally {
      this.preprocessor.clear();
    }
  }

  private async generateAfterKeptPrefix(
    messages: ExecutorchMessage[],
    keptPrefixLength: number,
    maxNewTokens?: number
  ): Promise<string> {
    const history = await Promise.all(
      messages.map((message) => this.toChatMessage(message))
    );
    const lead = history.slice(0, keptPrefixLength);
    const { tokens, reused } = await this.restoreKeptPrefix(lead);
    this.reusedPromptTokens = reused ? tokens : 0;
    const countToken = (token: string) => {
      this.generatedTokens += 1;
      this.onToken(token);
    };
    try {
      const prompt = this.preprocessor.process(
        history,
        history.length - lead.length,
        {
          addGenPrompt: true,
          enableThinking: enableThinkingFrom(this.templateFlags),
        }
      );
      const { response, stats, stalled } = await generateTurn(
        this.runner,
        prompt,
        {
          config: maxNewTokens
            ? { ...this.sampling, maxNewTokens }
            : this.sampling,
          stopTokens: this.stopTokens,
          stall: this.stall,
          onToken: countToken,
        }
      );
      this.generatedTokens = stats.numTokens;
      this.promptTokens = tokens + stats.prefill.numTokens;
      this.stalled = stalled;
      return response;
    } catch (error) {
      this.keptPrefix = null;
      throw error;
    } finally {
      this.preprocessor.clear();
    }
  }

  async primeKeptPrefix(messages: ExecutorchMessage[]): Promise<number> {
    const lead = await Promise.all(
      messages.map((message) => this.toChatMessage(message))
    );
    const { tokens, reused } = await this.restoreKeptPrefix(lead);
    return reused ? 0 : tokens;
  }

  toolPrefix(): ToolPrefix | null {
    return this.lastToolPrefix;
  }

  async primeToolPrefix(prefix: ToolPrefix): Promise<number> {
    const { key, preprocessor } = this.toolPreprocessorFor(prefix.tools);
    if (this.toolSession?.key === key) return 0;
    const history = [toToolChatMessage(prefix.system)];
    this.lastToolPrefix = prefix;
    this.keptPrefix = null;
    this.runner.reset(0);
    try {
      const prompt = preprocessor.process(history, 1, {
        addGenPrompt: false,
        enableThinking: prefix.enableThinking,
      });
      const primed = (await prefillTurn(this.runner, prompt))?.numTokens ?? 0;
      const pos = this.runner.getKVCacheState().pos;
      if (primed === 0 || pos !== primed) return 0;
      this.toolSession = { key, history, messageEnds: [pos] };
      return primed;
    } finally {
      preprocessor.clear();
    }
  }

  interrupt(): void {
    if (this.disposed) return;
    this.runner.stop();
  }

  getGeneratedTokenCount(): number {
    return this.generatedTokens;
  }

  getPromptTokensCount(): number {
    return this.promptTokens;
  }

  getReusedPromptTokensCount(): number {
    return this.reusedPromptTokens;
  }

  getMaxContextLength(): number {
    return this.runner.getKVCacheState().maxContextLen;
  }

  lastGenerationStalled(): boolean {
    return this.stalled;
  }

  delete(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.toolSession = null;
    this.toolPreprocessor?.preprocessor.dispose();
    this.preprocessor.dispose();
    this.runner.dispose();
  }

  private async toChatMessage(
    message: ExecutorchMessage
  ): Promise<ChatMessage> {
    const text = textOf(message.content);
    if (!message.mediaPath || this.imageSide === null) {
      return { role: message.role, content: text } as ChatMessage;
    }
    const decoded = await decodeImageRgba(message.mediaPath, this.imageSide);
    const image: ChatMediaInput = {
      kind: 'image',
      image: { ...decoded, format: 'rgba', layout: 'hwc' },
    };
    return { role: message.role, content: [image, text] } as ChatMessage;
  }
}

export type LLMEngineSurface = Pick<LLMEngine, keyof LLMEngine>;
