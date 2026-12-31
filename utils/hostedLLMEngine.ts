import { fetch } from 'expo/fetch';
import {
  HOSTED_CONNECT_TIMEOUT_MS,
  HOSTED_CONTEXT_WINDOW_TOKENS,
  HOSTED_DEFAULT_MAX_TOKENS,
  HOSTED_FIRST_TOKEN_TIMEOUT_MS,
  HOSTED_OWN_NETWORK_CONNECT_TIMEOUT_MS,
  HOSTED_OWN_NETWORK_SILENCE_TIMEOUT_MS,
  HOSTED_SILENCE_TIMEOUT_MS,
  type HostedFailure,
} from '../constants/hosted-models';
import type { LLMMessage } from '../types/llmMessage';
import type {
  LLMEngineGenerationConfig,
  LLMEngineSurface,
  ToolPrefix,
} from './llmEngine';
import { createSseDataReader } from './sseData';

const STREAM_END = '[DONE]';

interface HostedSource {
  baseUrl: string;
  remoteModelId: string;
  apiKey?: string | null;
  answersBeforeAsked?: boolean;
}

interface CompletionDelta {
  content?: string | null;
  reasoning?: string | null;
  reasoning_content?: string | null;
}

interface CompletionChunk {
  choices?: { delta?: CompletionDelta }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
  } | null;
  error?: unknown;
}

export class HostedModelError extends Error {
  constructor(
    message: string,
    readonly failure: HostedFailure = 'other'
  ) {
    super(message);
  }
}

const FAILURE_BY_STATUS: Record<number, HostedFailure> = {
  401: 'keyRefused',
  403: 'keyRefused',
  402: 'outOfCredit',
  404: 'modelGone',
  429: 'busy',
  503: 'busy',
};

const refusal = (status: number) =>
  new HostedModelError(
    `The server answered ${status}`,
    FAILURE_BY_STATUS[status] ?? 'other'
  );

export const hostedFailureOf = (error: unknown): HostedFailure =>
  error instanceof HostedModelError ? error.failure : 'unreachable';

const authorization = (apiKey?: string | null): Record<string, string> =>
  apiKey ? { Authorization: `Bearer ${apiKey}` } : {};

interface ListedModel {
  id?: unknown;
  architecture?: { output_modalities?: string[] };
}

const writesText = (entry: ListedModel) =>
  entry.architecture?.output_modalities?.includes('text') ?? true;

export const hostedKeyIsRefused = async (
  baseUrl: string,
  apiKey: string | null
): Promise<boolean> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HOSTED_CONNECT_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}/key`, {
      headers: authorization(apiKey),
      signal: controller.signal,
    });
    return response.status === 401 || response.status === 403;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

export const listHostedModels = async (
  baseUrl: string,
  apiKey?: string | null,
  timeoutMs: number = HOSTED_CONNECT_TIMEOUT_MS
): Promise<string[]> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl}/models`, {
      headers: authorization(apiKey),
      signal: controller.signal,
    });
    if (!response.ok) throw refusal(response.status);
    const body = (await response.json()) as { data?: ListedModel[] };
    return (body.data ?? [])
      .filter(writesText)
      .map((entry) => entry.id)
      .filter((id): id is string => typeof id === 'string');
  } finally {
    clearTimeout(timer);
  }
};

const samplingFields = (config: LLMEngineGenerationConfig) => {
  const topP = config.topP ?? config.topp;
  return {
    ...(config.temperature !== undefined && {
      temperature: config.temperature,
    }),
    ...(topP !== undefined && { top_p: topP }),
    ...(config.minP && { min_p: config.minP }),
    ...(config.repetitionPenalty &&
      config.repetitionPenalty !== 1 && {
        repetition_penalty: config.repetitionPenalty,
      }),
  };
};

interface WireMessage {
  role: LLMMessage['role'];
  content: LLMMessage['content'];
}

export const withLateSystemTurnsFolded = (
  messages: LLMMessage[]
): WireMessage[] =>
  messages.reduce<WireMessage[]>((wire, { role, content }, index) => {
    const previous = wire.at(-1);
    const isLateSystemTurn = role === 'system' && index > 0;
    if (isLateSystemTurn && previous?.role === 'user') {
      return [
        ...wire.slice(0, -1),
        { role: 'user', content: `${previous.content}\n\n${content}` },
      ];
    }
    return [...wire, { role: isLateSystemTurn ? 'user' : role, content }];
  }, []);

export class HostedLLMEngine implements LLMEngineSurface {
  private sampling: LLMEngineGenerationConfig = {};
  private templateFlags: Record<string, unknown> = {};
  private generatedTokens = 0;
  private promptTokens = 0;
  private reusedPromptTokens = 0;
  private reasonedBeforeAnswering = false;
  private activeRequest: AbortController | null = null;

  private constructor(
    private readonly source: HostedSource,
    private readonly onToken: (token: string) => void,
    private readonly onReasoningChange: (isReasoning: boolean) => void
  ) {}

  static async load(
    source: HostedSource,
    onToken: (token: string) => void,
    onReasoningChange: (isReasoning: boolean) => void = () => {}
  ): Promise<HostedLLMEngine> {
    if (source.answersBeforeAsked) {
      const available = await listHostedModels(
        source.baseUrl,
        source.apiKey,
        HOSTED_OWN_NETWORK_CONNECT_TIMEOUT_MS
      );
      if (!available.includes(source.remoteModelId)) {
        throw new HostedModelError(
          'The server no longer offers this model',
          'modelGone'
        );
      }
    }
    return new HostedLLMEngine(source, onToken, onReasoningChange);
  }

  configure({
    generationConfig,
  }: {
    generationConfig?: LLMEngineGenerationConfig;
  }): void {
    this.sampling = { ...this.sampling, ...generationConfig };
  }

  setChatTemplateFlags(flags: Record<string, unknown>): void {
    this.templateFlags = { ...flags };
  }

  async generate(
    messages: LLMMessage[],
    { maxNewTokens }: { maxNewTokens?: number } = {}
  ): Promise<string> {
    this.generatedTokens = 0;
    this.promptTokens = 0;
    this.reusedPromptTokens = 0;
    this.reasonedBeforeAnswering = false;
    const request = new AbortController();
    this.activeRequest = request;
    let response = '';
    let wentSilent = false;
    let silenceTimer: ReturnType<typeof setTimeout> | undefined;
    const expectTokenWithin = (limitMs: number) => {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => {
        wentSilent = true;
        request.abort();
      }, limitMs);
    };
    expectTokenWithin(HOSTED_FIRST_TOKEN_TIMEOUT_MS);
    const silenceLimitMs = this.source.answersBeforeAsked
      ? HOSTED_OWN_NETWORK_SILENCE_TIMEOUT_MS
      : HOSTED_SILENCE_TIMEOUT_MS;
    const stillWorking = () => expectTokenWithin(silenceLimitMs);
    try {
      await this.streamCompletion(
        messages,
        maxNewTokens,
        request,
        (token) => {
          response += token;
          this.generatedTokens += 1;
          this.onToken(token);
        },
        stillWorking
      );
    } catch (error) {
      if (!request.signal.aborted) throw error;
    } finally {
      this.onReasoningChange(false);
      clearTimeout(silenceTimer);
      if (this.activeRequest === request) this.activeRequest = null;
    }
    if (wentSilent) {
      throw new HostedModelError('The server stopped answering', 'wentSilent');
    }
    return response;
  }

  private async streamCompletion(
    messages: LLMMessage[],
    maxNewTokens: number | undefined,
    request: AbortController,
    onText: (text: string) => void,
    onActivity: () => void
  ): Promise<void> {
    const response = await fetch(`${this.source.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
        ...authorization(this.source.apiKey),
      },
      signal: request.signal,
      body: JSON.stringify({
        model: this.source.remoteModelId,
        messages: withLateSystemTurnsFolded(messages),
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: maxNewTokens ?? HOSTED_DEFAULT_MAX_TOKENS,
        ...(Object.keys(this.templateFlags).length > 0 && {
          chat_template_kwargs: this.templateFlags,
        }),
        ...samplingFields(this.sampling),
      }),
    });
    if (!response.ok || !response.body) throw refusal(response.status);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const events = createSseDataReader();
    while (!request.signal.aborted) {
      const { done, value } = await reader.read();
      if (done) {
        throw new HostedModelError('The connection closed mid-answer');
      }
      for (const data of events.push(decoder.decode(value, { stream: true }))) {
        if (request.signal.aborted) return;
        if (data === STREAM_END) return;
        this.readChunk(JSON.parse(data) as CompletionChunk, onText, onActivity);
      }
    }
  }

  private readChunk(
    chunk: CompletionChunk,
    onText: (text: string) => void,
    onActivity: () => void
  ) {
    if (chunk.error) throw new HostedModelError(JSON.stringify(chunk.error));
    const delta = chunk.choices?.[0]?.delta;
    if (delta?.reasoning || delta?.reasoning_content) {
      if (!this.reasonedBeforeAnswering) this.onReasoningChange(true);
      this.reasonedBeforeAnswering = true;
    }
    if (delta?.content) this.onReasoningChange(false);
    if (delta?.content || delta?.reasoning || delta?.reasoning_content) {
      onActivity();
    }
    if (delta?.content) onText(delta.content);
    if (!chunk.usage) return;
    this.promptTokens = chunk.usage.prompt_tokens ?? 0;
    if (!this.reasonedBeforeAnswering) {
      this.generatedTokens =
        chunk.usage.completion_tokens ?? this.generatedTokens;
    }
    this.reusedPromptTokens =
      chunk.usage.prompt_tokens_details?.cached_tokens ?? 0;
  }

  interrupt(): void {
    this.activeRequest?.abort();
  }

  delete(): void {
    this.interrupt();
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
    return HOSTED_CONTEXT_WINDOW_TOKENS;
  }

  lastGenerationStalled(): boolean {
    return false;
  }

  toolPrefix(): ToolPrefix | null {
    return null;
  }

  async primeToolPrefix(): Promise<number> {
    return 0;
  }

  async primeKeptPrefix(): Promise<number> {
    return 0;
  }
}
