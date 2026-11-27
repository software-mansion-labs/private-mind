import {
  type ConversationMemory,
  deviceWindowTokensFor,
  getContextWindowTokens,
  getConversationWindowTokens,
  isExtendedWindowAvailable,
} from '../constants/context-window';
import {
  CONTEXT_SIZE_SAME_AS_MEDIUM,
  chatContextSizeLabel,
  contextSizeModelLimitCopy,
  contextSizeThinkLimitCopy,
  contextSizeUnavailableCopy,
  CONVERSATION_MEMORY_DESCRIPTIONS,
  CONVERSATION_MEMORY_OPTION_LABELS,
  formatContextSize,
} from '../constants/conversation-memory-copy';
import type { Model } from '../database/modelRepository';

export interface ContextSizeOption {
  level: ConversationMemory;
  label: string;
  description: string;
  size: string | null;
  note: string | null;
  disabled: boolean;
}

export interface ContextSizeDevice {
  deviceRamGB: number;
  deviceName: string;
}

const needsExtendedWindow = (level: ConversationMemory): boolean =>
  level === 'medium' || level === 'high';

const highMatchesMedium = (deviceRamGB: number): boolean =>
  deviceWindowTokensFor('high', deviceRamGB) ===
  deviceWindowTokensFor('medium', deviceRamGB);

const noteFor = (
  level: ConversationMemory,
  device: ContextSizeDevice
): string | null => {
  if (!needsExtendedWindow(level)) return null;
  if (!isExtendedWindowAvailable(device.deviceRamGB)) {
    return contextSizeUnavailableCopy(level, device.deviceName);
  }
  if (level === 'high' && highMatchesMedium(device.deviceRamGB)) {
    return CONTEXT_SIZE_SAME_AS_MEDIUM;
  }
  return null;
};

const sizeFor = (level: ConversationMemory, deviceRamGB: number) => {
  const tokens = deviceWindowTokensFor(level, deviceRamGB);
  return tokens === null ? null : formatContextSize(tokens);
};

const CONTEXT_SIZE_DISPLAY_ORDER: readonly ConversationMemory[] = [
  'auto',
  'low',
  'medium',
  'high',
];

export const contextSizeOptionsFor = (
  device: ContextSizeDevice
): ContextSizeOption[] => {
  const extendedAvailable = isExtendedWindowAvailable(device.deviceRamGB);
  return CONTEXT_SIZE_DISPLAY_ORDER.map((level) => ({
    level,
    label: CONVERSATION_MEMORY_OPTION_LABELS[level],
    description: CONVERSATION_MEMORY_DESCRIPTIONS[level],
    size: sizeFor(level, device.deviceRamGB),
    note: noteFor(level, device),
    disabled: needsExtendedWindow(level) && !extendedAvailable,
  }));
};

export const effectiveContextSize = (
  chosen: ConversationMemory,
  deviceRamGB: number
): ConversationMemory =>
  needsExtendedWindow(chosen) && !isExtendedWindowAvailable(deviceRamGB)
    ? 'auto'
    : chosen;

export interface ChatContextEnvironment {
  chosen: ConversationMemory;
  deviceRamGB: number;
  model?: Model | null;
  modelCapacityTokens?: number;
  modelFitsDevice: boolean;
  thinking: boolean;
}

export interface ChatContextSize {
  label: string;
  note: string | null;
}

const levelOnly = (level: ConversationMemory): ChatContextSize => ({
  label: CONVERSATION_MEMORY_OPTION_LABELS[level],
  note: null,
});

const limitedTo = (
  level: ConversationMemory,
  levelTokens: number | null,
  tokens: number,
  noteCopy: (size: string) => string
): ChatContextSize => {
  const size = formatContextSize(tokens);
  const label = CONVERSATION_MEMORY_OPTION_LABELS[level];
  return {
    label:
      levelTokens !== null && tokens < levelTokens
        ? chatContextSizeLabel(label, size)
        : label,
    note: noteCopy(size),
  };
};

const thinkingShrinks = (
  level: ConversationMemory,
  env: ChatContextEnvironment
): boolean => level !== 'low' && env.thinking && env.model?.thinking === true;

export const chatContextSizeFor = (
  env: ChatContextEnvironment
): ChatContextSize => {
  const { model, deviceRamGB } = env;
  const level = effectiveContextSize(env.chosen, deviceRamGB);
  const levelTokens = deviceWindowTokensFor(level, deviceRamGB);
  if (!model) return levelOnly(level);
  if (thinkingShrinks(level, env)) {
    return limitedTo(
      level,
      levelTokens,
      getContextWindowTokens(model),
      contextSizeThinkLimitCopy
    );
  }
  if (env.modelCapacityTokens === undefined || levelTokens === null) {
    return levelOnly(level);
  }
  const tokens = getConversationWindowTokens(model, {
    thinking: false,
    deviceRamGB,
    modelCapacityTokens: env.modelCapacityTokens,
    memory: env.chosen,
    modelFitsDevice: env.modelFitsDevice,
  });
  if (tokens >= levelTokens) return levelOnly(level);
  return limitedTo(level, levelTokens, tokens, contextSizeModelLimitCopy);
};
