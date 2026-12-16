import { fetch } from 'expo/fetch';
import {
  HOSTED_CONNECT_TIMEOUT_MS,
  HOSTED_CONTEXT_WINDOW_TOKENS,
  HOSTED_DEFAULT_MAX_TOKENS,
  HOSTED_FIRST_TOKEN_TIMEOUT_MS,
  HOSTED_SILENCE_TIMEOUT_MS,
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
}

interface CompletionChunk {
  choices?: { delta?: { content?: string | null } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
  } | null;
  error?: unknown;
}

export class HostedModelError extends Error {}

export const listHostedModels = async (baseUrl: string): Promise<string[]> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HOSTED_CONNECT_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}/models`, {
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new HostedModelError(`The server answered ${response.status}`);
    }
    const body = (await response.json()) as { data?: { id?: unknown }[] };
    return (body.data ?? [])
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

export class HostedLLMEngine implements LLMEngineSurface {
  private sampling: LLMEngineGenerationConfig = {};
  private templateFlags: Record<string, unknown> = {};
  private generatedTokens = 0;
  private promptTokens = 0;
  private reusedPromptTokens = 0;
  private activeRequest: AbortController | null = null;

  private constructor(
    private readonly source: HostedSource,
    private readonly onToken: (token: string) => void
  ) {}

  static async load(
    source: HostedSource,
    onToken: (token: string) => void
  ): Promise<HostedLLMEngine> {
    const available = await listHostedModels(source.baseUrl);
    if (!available.includes(source.remoteModelId)) {
      throw new HostedModelError('The server no longer offers this model');
    }
    return new HostedLLMEngine(source, onToken);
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
    try {
      await this.streamCompletion(messages, maxNewTokens, request, (token) => {
        expectTokenWithin(HOSTED_SILENCE_TIMEOUT_MS);
        response += token;
        this.generatedTokens += 1;
        this.onToken(token);
      });
    } catch (error) {
      if (!request.signal.aborted) throw error;
    } finally {
      clearTimeout(silenceTimer);
      if (this.activeRequest === request) this.activeRequest = null;
    }
    if (wentSilent) throw new HostedModelError('The Mac stopped answering');
    return response;
  }

  private async streamCompletion(
    messages: LLMMessage[],
    maxNewTokens: number | undefined,
    request: AbortController,
    onText: (text: string) => void
  ): Promise<void> {
    const response = await fetch(`${this.source.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
      },
      signal: request.signal,
      body: JSON.stringify({
        model: this.source.remoteModelId,
        messages: messages.map(({ role, content }) => ({ role, content })),
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: maxNewTokens ?? HOSTED_DEFAULT_MAX_TOKENS,
        chat_template_kwargs: this.templateFlags,
        ...samplingFields(this.sampling),
      }),
    });
    if (!response.ok || !response.body) {
      throw new HostedModelError(`The server answered ${response.status}`);
    }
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
        this.readChunk(JSON.parse(data) as CompletionChunk, onText);
      }
    }
  }

  private readChunk(chunk: CompletionChunk, onText: (text: string) => void) {
    if (chunk.error) throw new HostedModelError(JSON.stringify(chunk.error));
    const text = chunk.choices?.[0]?.delta?.content;
    if (text) onText(text);
    if (!chunk.usage) return;
    this.promptTokens = chunk.usage.prompt_tokens ?? 0;
    this.generatedTokens =
      chunk.usage.completion_tokens ?? this.generatedTokens;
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
}
