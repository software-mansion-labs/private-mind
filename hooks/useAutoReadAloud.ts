import { useEffect } from 'react';
import {
  readAloudBlockedByModel,
  useReadAloudStore,
} from '../store/readAloudStore';
import { useLLMStore } from '../store/llmStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSTTStore } from '../store/sttStore';
import { finishedAnswerOf } from '../utils/autoReadAloud';
import { readAloudPlanFor } from '../utils/readAloudPlan';
import { isReadAloudSupported } from '../utils/readAloudSupport';

export const useAutoReadAloud = (chatId: number, suspended: boolean) => {
  const enabled = useSettingsStore((state) => state.readAloudAuto);

  useEffect(() => {
    if (!enabled || suspended) return;
    return useLLMStore.subscribe((next, previous) => {
      const answer = finishedAnswerOf(previous, next, chatId);
      if (!answer || readAloudBlockedByModel(next)) return;
      if (!isReadAloudSupported()) return;
      if (useSTTStore.getState().isDictating) return;
      const plan = readAloudPlanFor(
        answer,
        useSettingsStore.getState().readAloudVoices
      );
      if (plan) useReadAloudStore.getState().toggle(answer.id, plan);
    });
  }, [chatId, enabled, suspended]);
};
