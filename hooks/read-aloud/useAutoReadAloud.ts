import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import {
  readAloudBlockedByModel,
  useReadAloudStore,
} from '../../store/readAloudStore';
import { useLLMStore } from '../../store/llmStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useSTTStore } from '../../store/sttStore';
import { LIVE_SPEECH } from '../../constants/read-aloud';
import {
  finishedAnswerOf,
  streamingAnswerOf,
} from '../../utils/read-aloud/autoReadAloud';
import {
  expectedAnswerLanguageOf,
  readAloudPlanFor,
} from '../../utils/read-aloud/readAloudPlan';
import { isReadAloudSupported } from '../../utils/read-aloud/readAloudSupport';
import { liveSpeechKeepsUp } from '../../utils/read-aloud/liveSpeech';
import { liveSpeedConfigKey } from '../../utils/read-aloud/readAloudDelivery';

const liveVoiceKeepsUp = () =>
  liveSpeechKeepsUp(
    useSettingsStore.getState().readAloudSpeedByConfig[
      liveSpeedConfigKey(Platform.OS)
    ]
  );

const readsWhileWriting = () =>
  LIVE_SPEECH && isReadAloudSupported() && liveVoiceKeepsUp();

export const useAutoReadAloud = (chatId: number, suspended: boolean) => {
  const enabled = useSettingsStore((state) => state.readAloudAuto);

  useEffect(() => {
    if (!enabled || suspended) return;
    if (LIVE_SPEECH && isReadAloudSupported()) {
      useReadAloudStore
        .getState()
        .prewarmLive()
        .catch(() => {});
    }
    let turn = 0;
    let liveTurn: number | null = null;
    let liveReady = false;
    let latestStreamed = '';
    const stopListening = useLLMStore.subscribe((next, previous) => {
      const readAloud = useReadAloudStore.getState();
      const readsThisTurnLive = liveTurn === turn || readsWhileWriting();
      const streaming = readsThisTurnLive
        ? streamingAnswerOf(next, chatId)
        : null;
      if (streaming !== null) {
        latestStreamed = streaming;
        if (liveTurn !== turn) {
          const startedIn = turn;
          liveTurn = turn;
          liveReady = false;
          readAloud
            .beginLive(
              () => turn === startedIn,
              expectedAnswerLanguageOf(next.activeChatMessages)
            )
            .then((started) => {
              if (!started || turn !== startedIn) return;
              liveReady = true;
              useReadAloudStore.getState().feedLive(latestStreamed);
            });
        } else if (liveReady) {
          readAloud.feedLive(streaming);
        }
        return;
      }
      const turnEnded = previous.isGenerating && !next.isGenerating;
      const liveTurnEnded = turnEnded && liveTurn === turn;
      if (turnEnded) turn += 1;
      const answer = finishedAnswerOf(previous, next, chatId);
      if (liveTurnEnded && readAloud.closeLive(answer)) return;
      if (!answer || readAloudBlockedByModel(next)) return;
      if (!isReadAloudSupported()) return;
      if (useSTTStore.getState().isDictating) return;
      const plan = readAloudPlanFor(
        answer,
        useSettingsStore.getState().readAloudVoices
      );
      if (!plan) return;
      if (LIVE_SPEECH && !liveVoiceKeepsUp()) {
        readAloud.readWrittenAnswer(answer);
        return;
      }
      readAloud.toggle(answer.id, plan);
    });
    return () => {
      stopListening();
      const leavesLiveReadingOpen = liveTurn === turn;
      turn += 1;
      if (leavesLiveReadingOpen) useReadAloudStore.getState().closeLive(null);
    };
  }, [chatId, enabled, suspended]);

  useEffect(() => {
    if (enabled || !LIVE_SPEECH) return;
    useReadAloudStore.getState().releaseLive();
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !LIVE_SPEECH || !isReadAloudSupported()) return;
    const appState = AppState.addEventListener('change', (state) => {
      const readAloud = useReadAloudStore.getState();
      if (state === 'background') readAloud.releaseLive();
      if (state === 'active' && !suspended) {
        readAloud.prewarmLive().catch(() => {});
      }
    });
    return () => appState.remove();
  }, [enabled, suspended]);
};
