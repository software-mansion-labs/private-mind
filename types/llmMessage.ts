export type LLMMessageRole = 'user' | 'assistant' | 'system' | 'tool';

export interface LLMToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface LLMMessage {
  role: LLMMessageRole;
  content: string;
  mediaPath?: string;
  toolCalls?: LLMToolCall[];
  toolName?: string;
}
