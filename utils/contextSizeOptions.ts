import {
  type ConversationMemory,
  deviceWindowTokensFor,
  isExtendedWindowAvailable,
} from '../constants/context-window';
import {
  contextSizeUnavailableCopy,
  CONVERSATION_MEMORY_DESCRIPTIONS,
  CONVERSATION_MEMORY_OPTION_LABELS,
  formatContextSize,
} from '../constants/conversation-memory-copy';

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

const isLevelUnavailable = (
  level: ConversationMemory,
  deviceRamGB: number
): boolean => {
  if (!needsExtendedWindow(level)) return false;
  if (!isExtendedWindowAvailable(deviceRamGB)) return true;
  return level === 'high' && highMatchesMedium(deviceRamGB);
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
): ContextSizeOption[] =>
  CONTEXT_SIZE_DISPLAY_ORDER.map((level) => {
    const unavailable = isLevelUnavailable(level, device.deviceRamGB);
    return {
      level,
      label: CONVERSATION_MEMORY_OPTION_LABELS[level],
      description: CONVERSATION_MEMORY_DESCRIPTIONS[level],
      size: unavailable ? null : sizeFor(level, device.deviceRamGB),
      note: unavailable
        ? contextSizeUnavailableCopy(level, device.deviceName)
        : null,
      disabled: unavailable,
    };
  });

export const effectiveContextSize = (
  chosen: ConversationMemory,
  deviceRamGB: number
): ConversationMemory => {
  if (!isLevelUnavailable(chosen, deviceRamGB)) return chosen;
  return isExtendedWindowAvailable(deviceRamGB) ? 'medium' : 'auto';
};
