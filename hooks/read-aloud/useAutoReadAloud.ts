import { useEffect } from 'react';
import { Platform } from 'react-native';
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
import { readAloudPlanFor } from '../../utils/read-aloud/readAloudPlan';
import { isReadAloudSupported } from '../../utils/read-aloud/readAloudSupport';
import { liveSpeechKeepsUp } from '../../utils/read-aloud/liveSpeech';
import { liveSpeedConfigKey } from '../../utils/read-aloud/readAloudDelivery';
import { liveVoice } from '../../utils/live-mode/liveVoice';
import { liveModeIsOn } from '../../utils/live-mode/spokenStyle';

const liveVoiceKeepsUp = () =>
  !(liveModeIsOn() && liveVoice().afterWritten) &&
  ((liveModeIsOn() && liveVoice().alwaysWhileWriting) ||
    liveSpeechKeepsUp(
      useSettingsStore.getState().readAloudSpeedByConfig[
        liveSpeedConfigKey(Platform.OS)
      ]
    ));

const readsWhileWriting = () =>
  LIVE_SPEECH && isReadAloudSupported() && liveVoiceKeepsUp();

export const useAutoReadAloud = (
  chatId: number,
  suspended: boolean,
  forced = false
) => {
  const autoplay = useSettingsStore((state) => state.readAloudAuto);
  const enabled = autoplay || forced;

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
    return useLLMStore.subscribe((next, previous) => {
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
            .beginLive(() => turn === startedIn)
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
      if (turnEnded) turn += 1;
      const answer = finishedAnswerOf(previous, next, chatId);
      if (LIVE_SPEECH && turnEnded && readAloud.closeLive(answer)) return;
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
  }, [chatId, enabled, suspended]);

  useEffect(() => {
    if (enabled || !LIVE_SPEECH) return;
    useReadAloudStore.getState().releaseLive();
  }, [enabled]);
};
