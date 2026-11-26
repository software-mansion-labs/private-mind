import type { Model } from '../../../database/modelRepository';
import {
  isToolCallingReady,
  isWebSearchReady,
} from '../../../constants/model-profiles';
import { useSettingsStore } from '../../../store/settingsStore';
import {
  createChatTools,
  type ChatToolSet,
} from '../../../utils/tools/chatTools';
import { readDeviceStatus } from '../../../utils/tools/deviceStatus';

export interface ToolTurnParams {
  model: Model | null;
  thinkingEnabled: boolean;
  imagePath?: string;
  answersFromDocument: boolean;
  webSearchEnabled: boolean;
  searchWeb: (query: string, signal?: AbortSignal) => Promise<string>;
}

const toolsAllowedThisTurn = ({
  model,
  thinkingEnabled,
  imagePath,
  answersFromDocument,
}: Omit<ToolTurnParams, 'webSearchEnabled' | 'searchWeb'>): boolean =>
  useSettingsStore.getState().toolCallingEnabled &&
  isToolCallingReady(model) &&
  !thinkingEnabled &&
  !imagePath &&
  !answersFromDocument;

export const chatToolsForTurn = (
  params: ToolTurnParams
): ChatToolSet | undefined => {
  if (!toolsAllowedThisTurn(params)) return undefined;
  const offersWebSearch =
    params.webSearchEnabled && isWebSearchReady(params.model);
  return createChatTools({
    now: () => new Date(),
    readDeviceStatus,
    searchWeb: offersWebSearch ? params.searchWeb : undefined,
  });
};
