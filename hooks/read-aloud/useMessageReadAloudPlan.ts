import { useMemo } from 'react';
import type { Message } from '../../database/chatRepository';
import { useLLMStore } from '../../store/llmStore';
import { readAloudBlockedByModel } from '../../store/readAloudStore';
import { useSettingsStore } from '../../store/settingsStore';
import {
  readAloudPlanFor,
  type ReadAloudPlan,
} from '../../utils/read-aloud/readAloudPlan';
import { useReadAloudSupported } from './useReadAloudSupported';

export const useMessageReadAloudPlan = (
  { role, content }: Pick<Message, 'role' | 'content'>,
  offered: boolean
): ReadAloudPlan | null => {
  const modelBlocksReadAloud = useLLMStore(readAloudBlockedByModel);
  const readAloudSupported = useReadAloudSupported();
  const readAloudVoices = useSettingsStore((state) => state.readAloudVoices);

  const plan = useMemo(
    () =>
      offered ? readAloudPlanFor({ role, content }, readAloudVoices) : null,
    [offered, role, content, readAloudVoices]
  );

  return !modelBlocksReadAloud && readAloudSupported ? plan : null;
};
