import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioManager } from 'react-native-audio-api';
import Toast from 'react-native-toast-message';
import { useLLMStore } from '../store/llmStore';
import { useReadAloudStore } from '../store/readAloudStore';
import {
  sendWasRefused,
  type SendRefusal,
} from '../components/chat-screen/send/sendRefusal';
import {
  createMicrophoneSource,
  type LiveAudioSource,
} from '../utils/live-mode/audioSource';
import {
  createLiveSession,
  type LivePhase,
  type LiveSession,
} from '../utils/live-mode/liveSession';
import {
  loadLiveTranscriber,
  type LiveSttEngine,
  type LiveTranscriber,
} from '../utils/live-mode/liveTranscriber';
import {
  appendLiveTestResult,
  createScriptedSource,
  recordingTheRoom,
  readLiveTestScript,
} from '../utils/live-mode/scriptedSource';
import {
  setLiveTurnExtras,
  setSpokenStyle,
} from '../utils/live-mode/spokenStyle';
import { setLiveVoice } from '../utils/live-mode/liveVoice';
import { closeContextKeptAcrossLiveTurns } from '../utils/read-aloud/pcmPlayer';
import { markLive, takeLiveTrace } from '../utils/live-mode/liveTrace';
import { sharingLiveAudio } from '../utils/live-mode/liveAudioTap';
import { useSettingsStore } from '../store/settingsStore';
import { useWebSearchStore } from '../store/webSearchStore';
import { showPermissionToast } from '../utils/permissionToast';
import { useStableCallback } from './useStableCallback';

export const LIVE_STT_ENGINE: LiveSttEngine = 'cohere';

type SendOutcome = boolean | void | SendRefusal;

interface Options {
  onSend: (text: string) => SendOutcome | Promise<SendOutcome>;
}

interface Running {
  session: LiveSession;
  transcriber: LiveTranscriber;
}

export interface LiveMode {
  phase: LivePhase;
  heard: string;
  start: () => Promise<void>;
  interrupt: () => void;
  stop: () => void;
}

const stopAnswer = () => {
  if (useLLMStore.getState().isGenerating) useLLMStore.getState().interrupt();
  useReadAloudStore
    .getState()
    .stop()
    .catch(() => {});
};

const hasAnswerText = () => {
  const { isGenerating, activeChatMessages } = useLLMStore.getState();
  const last = activeChatMessages[activeChatMessages.length - 1];
  return (
    isGenerating && last?.role === 'assistant' && last.content.trim() !== ''
  );
};

const lastAnswerCharacters = () => {
  const { activeChatMessages } = useLLMStore.getState();
  const last = activeChatMessages[activeChatMessages.length - 1];
  return last?.role === 'assistant' ? last.content.length : 0;
};

const LEVEL_LOG_EVERY_CHUNKS = 7;

const heardLevelsLogged = (
  source: LiveAudioSource,
  log: ((result: object) => Promise<void>) | null
): LiveAudioSource => {
  if (!log) return source;
  let chunks = 0;
  let loudest = 0;
  let energy = 0;
  let samples = 0;
  return {
    ...source,
    start: (onChunk) =>
      source.start((chunk) => {
        for (const value of chunk) {
          loudest = Math.max(loudest, Math.abs(value));
          energy += value * value;
        }
        samples += chunk.length;
        chunks += 1;
        if (chunks % LEVEL_LOG_EVERY_CHUNKS === 0) {
          log({
            level: Math.sqrt(energy / samples),
            peak: loudest,
            at: Date.now(),
          });
          loudest = 0;
          energy = 0;
          samples = 0;
        }
        onChunk(chunk);
      }),
  };
};

export function useLiveMode({ onSend }: Options): LiveMode {
  const [phase, setPhase] = useState<LivePhase>('off');
  const [heard, setHeard] = useState('');
  const running = useRef<Running | null>(null);
  const startAbandoned = useRef(false);

  const send = useStableCallback(async (text: string) => {
    markLive('sent');
    const outcome = await onSend(text);
    return !sendWasRefused(outcome ?? true);
  });

  const release = useCallback(() => {
    const current = running.current;
    running.current = null;
    current?.transcriber.release();
  }, []);

  const followPhase = useCallback(
    (next: LivePhase) => {
      setPhase(next);
      setSpokenStyle(next !== 'off');
      if (next === 'off') {
        setLiveVoice({});
        closeContextKeptAcrossLiveTurns();
        AudioManager.setAudioSessionActivity(false).catch(() => {});
        release();
      }
    },
    [release]
  );

  const stop = useCallback(() => {
    startAbandoned.current = true;
    if (running.current) running.current.session.stop();
    else setPhase('off');
  }, []);

  const start = useCallback(async () => {
    if (running.current || phase !== 'off') return;
    startAbandoned.current = false;
    setHeard('');
    setPhase('starting');
    try {
      const script = await readLiveTestScript();
      const hearsMicrophone = !script || script.microphone === true;
      if (hearsMicrophone) {
        const permission = await AudioManager.requestRecordingPermissions();
        if (permission !== 'Granted') {
          showPermissionToast('Microphone permission is required to talk.');
          setPhase('off');
          return;
        }
      }
      setLiveTurnExtras(script?.extras ?? {});
      setLiveVoice(script?.voice ?? {});
      if (script?.web) {
        useWebSearchStore
          .getState()
          .setEnabled(useLLMStore.getState().activeChatId, true);
      }
      const engine = script?.engine ?? LIVE_STT_ENGINE;
      const transcriber = await loadLiveTranscriber(engine, script?.language);
      if (startAbandoned.current) {
        transcriber.release();
        setPhase('off');
        return;
      }
      const finishScript = () => {
        appendLiveTestResult({ done: true, engine, at: Date.now() });
        stop();
      };
      const scripted =
        script && !hearsMicrophone
          ? createScriptedSource(script, finishScript)
          : null;
      const logTestResult = script ? appendLiveTestResult : null;
      const session = createLiveSession({
        transcriber,
        source: sharingLiveAudio(
          scripted ??
            heardLevelsLogged(
              script?.recordRoom
                ? recordingTheRoom(createMicrophoneSource())
                : createMicrophoneSource(),
              logTestResult
            )
        ),
        send,
        isGenerating: () => useLLMStore.getState().isGenerating,
        hasAnswerText,
        speechPhase: () => useReadAloudStore.getState().phase,
        stopAnswer,
        onPhase: (next) => {
          if (next === 'listening') {
            logTestResult?.({ listening: true, at: Date.now() });
          }
          followPhase(next);
        },
        onHeard: setHeard,
        onTurn: logTestResult
          ? (turn) =>
              logTestResult({
                clip: scripted?.currentClip() ?? null,
                engine,
                at: Date.now(),
                voiceSpeeds: useSettingsStore.getState().readAloudSpeedByConfig,
                answerCharacters: lastAnswerCharacters(),
                trace: takeLiveTrace(),
                ...turn,
              })
          : undefined,
        onError: (error) => {
          console.error('Live mode failed:', error);
          logTestResult?.({ error: String(error), at: Date.now() });
          Toast.show({
            type: 'defaultToast',
            text1: 'Live mode stopped. Try again.',
          });
        },
      });
      running.current = { session, transcriber };
      await session.start();
    } catch (error) {
      console.error('Live mode could not start:', error);
      release();
      setPhase('off');
      Toast.show({
        type: 'defaultToast',
        text1: 'Could not start live mode. Try again.',
      });
    }
  }, [phase, send, followPhase, release, stop]);

  const interrupt = useCallback(() => {
    running.current?.session.interrupt();
  }, []);

  useEffect(
    () => () => {
      startAbandoned.current = true;
      running.current?.session.stop();
      running.current?.transcriber.release();
      running.current = null;
    },
    []
  );

  return { phase, heard, start, interrupt, stop };
}
