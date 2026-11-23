import { AppState, Platform } from 'react-native';
import Toast from 'react-native-toast-message';
import { AudioManager } from 'react-native-audio-api';
import {
  createReverbTextToSpeech,
  type ReverbDefaultVoiceName,
  type ReverbLanguage,
  type ReverbTextToSpeech,
} from 'react-native-executorch';
import { create } from 'zustand';
import { useLLMStore } from './llmStore';
import { pauseModelDownloadsWhile } from './modelStore';
import { useSTTStore } from './sttStore';
import { createPcmPlayer, type PcmPlayer } from '../utils/pcmPlayer';
import { loadCustomVoice } from '../utils/customVoices';
import {
  chosenVoiceKey,
  isCustomVoiceKey,
  customVoiceId,
} from '../utils/readAloudVoices';
import {
  deliveryModeFor,
  modeForFactor,
  readAloudConfigKey,
  representativeFactor,
  speedVerdictFor,
  synthesisFraction,
  type DeliveryMode,
} from '../utils/readAloudDelivery';
import { splitSpeechOpener } from '../utils/speechOpener';
import { isCreatingVoice } from '../utils/voiceCreationLock';
import {
  cancelReadAloudFetch,
  isReadAloudDownloaded,
  localReadAloudModel,
  readAloudDownloadBytes,
} from '../utils/readAloudModelFiles';
import type { ReadAloudPlan } from '../utils/readAloudPlan';
import {
  isOutOfSpaceError,
  shortfallBehind,
  showNotEnoughStorage,
} from '../utils/storageSpace';
import { useSettingsStore } from './settingsStore';
import {
  READ_ALOUD_PREVIEW_SLOT,
  READ_ALOUD_BUSY_MESSAGE,
  READ_ALOUD_DICTATING_MESSAGE,
  READ_ALOUD_MODEL_FILES_LABEL,
  READ_ALOUD_PROGRESS_INTERVAL_MS,
  READ_ALOUD_QUALITY_STEPS,
  READ_ALOUD_CACHE_MAX_SECONDS,
  READ_ALOUD_SLOW_NOTICE_MESSAGE,
  READ_ALOUD_TOO_SLOW_NOTICE_MESSAGE,
  type ReadAloudQuality,
} from '../constants/read-aloud';

export type ReadAloudPhase =
  | 'idle'
  | 'downloading'
  | 'preparing'
  | 'synthesizing'
  | 'speaking'
  | 'buffering'
  | 'paused'
  | 'finished';

export interface ReadAloudRecording {
  messageId: number;
  voice: string;
  language: ReverbLanguage;
  text: string;
  speed: number;
  quality: ReadAloudQuality;
  configKey: string;
  sampleRate: number;
  chunks: Float32Array[];
  seconds: number;
}

export const READ_ALOUD_FAILED_MESSAGE =
  'Could not read this answer aloud. Try again.';

export const readAloudBlockedByModel = (
  llm: ReturnType<typeof useLLMStore.getState>
): boolean =>
  llm.isGenerating ||
  llm.isProcessingPrompt ||
  llm.isBenchmarking ||
  llm.isLoading;

const speakerFor = async (voice: string) => {
  if (!isCustomVoiceKey(voice)) return voice as ReverbDefaultVoiceName;
  try {
    return await loadCustomVoice(customVoiceId(voice));
  } catch (error) {
    useSettingsStore.getState().forgetReadAloudVoice(voice);
    throw error;
  }
};

export interface ReadAloudStore {
  messageId: number | null;
  voice: string | null;
  phase: ReadAloudPhase;
  downloadProgress: number;
  synthesisProgress: number;
  lastRealTimeFactor: number | null;
  toggle: (messageId: number, plan: ReadAloudPlan) => Promise<void>;
  replay: () => Promise<void>;
  getPlaybackFraction: () => number;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  stop: () => Promise<void>;
}

interface Session {
  messageId: number;
  plan: ReadAloudPlan;
  cancelled: boolean;
  fetching: boolean;
  player: PcmPlayer | null;
  module: ReverbTextToSpeech<ReverbDefaultVoiceName> | null;
  audioClaim: number;
  starved: boolean;
  synthesisDone: boolean;
  chunks: Float32Array[];
  fed: number;
  sampleRate: number;
  seconds: number;
  complete: boolean;
  playedToEnd: boolean;
  replayOf: ReadAloudRecording | null;
  configKey: string;
  speed: number;
  quality: ReadAloudQuality;
}

const IDLE_STATE = {
  messageId: null,
  voice: null,
  phase: 'idle' as ReadAloudPhase,
  downloadProgress: 0,
  synthesisProgress: 0,
};

const MS_PER_SECOND = 1000;

const currentConfigKey = () => {
  const { readAloudEngine, readAloudQuality } = useSettingsStore.getState();
  return readAloudConfigKey(Platform.OS, readAloudEngine, readAloudQuality);
};

const isRecordingFresh = (recording: ReadAloudRecording): boolean => {
  const settings = useSettingsStore.getState();
  return (
    recording.speed === settings.readAloudSpeed &&
    recording.configKey === currentConfigKey() &&
    recording.voice ===
      chosenVoiceKey(recording.language, settings.readAloudVoices)
  );
};

export const useReadAloudStore = create<ReadAloudStore>((set, get) => {
  let current: Session | null = null;
  let windingDown: Promise<void> = Promise.resolve();
  let recording: ReadAloudRecording | null = null;

  const isCurrent = (session: Session) => current === session;

  const recordingOf = (session: Session): ReadAloudRecording | null => {
    if (session.replayOf) return session.replayOf;
    const keepable =
      session.complete &&
      session.messageId !== READ_ALOUD_PREVIEW_SLOT &&
      session.chunks.length > 0 &&
      session.seconds <= READ_ALOUD_CACHE_MAX_SECONDS;
    if (!keepable) return null;
    return {
      messageId: session.messageId,
      voice: session.plan.voice,
      language: session.plan.language,
      text: session.plan.text,
      speed: session.speed,
      quality: session.quality,
      configKey: session.configKey,
      sampleRate: session.sampleRate,
      chunks: session.chunks,
      seconds: session.seconds,
    };
  };

  const finishedState = (kept: ReadAloudRecording) => ({
    ...IDLE_STATE,
    messageId: kept.messageId,
    voice: kept.voice,
    phase: 'finished' as ReadAloudPhase,
    synthesisProgress: 1,
  });

  const cancel = (
    session: Session,
    { keep = false }: { keep?: boolean } = {}
  ): Promise<void> => {
    if (session.cancelled) return windingDown;
    session.cancelled = true;
    if (isCurrent(session)) {
      current = null;
      const kept = keep ? recordingOf(session) : null;
      recording = kept;
      set(kept ? finishedState(kept) : IDLE_STATE);
    }
    session.player?.stop();
    try {
      session.module?.synthesizeStop();
    } catch (error) {
      console.warn('Could not stop the read-aloud synthesis', error);
    }
    if (session.fetching) {
      cancelReadAloudFetch(session.plan.voice, () => session.fetching);
    }
    return windingDown;
  };

  const report = (session: Session, error: unknown) => {
    if (session.cancelled) return;
    console.warn('Read aloud failed', error);
    if (isOutOfSpaceError(error)) {
      showNotEnoughStorage(
        READ_ALOUD_MODEL_FILES_LABEL,
        shortfallBehind(error, readAloudDownloadBytes())
      );
      return;
    }
    Toast.show({ type: 'defaultToast', text1: READ_ALOUD_FAILED_MESSAGE });
  };

  const fetchModel = async (session: Session) => {
    const { voice } = session.plan;
    const downloaded = await isReadAloudDownloaded(voice);
    if (session.cancelled) return null;

    let lastPublishedAt = 0;
    const publish = (progress: number) => {
      if (session.cancelled) return;
      const now = Date.now();
      if (now - lastPublishedAt < READ_ALOUD_PROGRESS_INTERVAL_MS) return;
      lastPublishedAt = now;
      set({ downloadProgress: progress });
    };

    const load = () => localReadAloudModel(voice, publish);
    session.fetching = true;
    try {
      if (downloaded) return await load();
      set({ phase: 'downloading', downloadProgress: 0 });
      return await pauseModelDownloadsWhile(load);
    } finally {
      session.fetching = false;
    }
  };

  const starve = (session: Session) => {
    if (session.cancelled || session.synthesisDone) return;
    session.starved = true;
    if (!isCurrent(session) || get().phase !== 'speaking') return;
    set({ phase: 'buffering' });
  };

  const feed = (session: Session) => {
    session.starved = false;
    if (!isCurrent(session) || get().phase !== 'buffering') return;
    set({ phase: 'speaking' });
  };

  const enqueuePending = (session: Session) => {
    session.player ??= createPcmPlayer(session.sampleRate, {
      onStarved: () => starve(session),
      onFed: () => feed(session),
    });
    while (session.fed < session.chunks.length) {
      session.player.enqueue(session.chunks[session.fed]!);
      session.fed += 1;
    }
  };

  const activateAudio = async (session: Session) => {
    AudioManager.setAudioSessionOptions({
      iosCategory: 'playback',
      iosMode: 'spokenAudio',
    });
    await AudioManager.setAudioSessionActivity(true);
    return !session.cancelled;
  };

  const rememberSpeed = (session: Session, factors: number[]) => {
    const factor = representativeFactor(factors);
    if (factor === null) return;
    const settings = useSettingsStore.getState();
    settings.recordReadAloudSpeed(session.configKey, factor);
    if (session.messageId === READ_ALOUD_PREVIEW_SLOT) return;
    const verdict = speedVerdictFor(factor);
    if (verdict === 'slow' && !settings.readAloudSlowNoticeShown) {
      settings.markReadAloudSlowNoticeShown();
      Toast.show({
        type: 'defaultToast',
        text1: READ_ALOUD_SLOW_NOTICE_MESSAGE,
      });
    }
    if (verdict === 'too-slow' && !settings.readAloudTooSlowNoticeShown) {
      settings.markReadAloudTooSlowNoticeShown();
      Toast.show({
        type: 'defaultToast',
        text1: READ_ALOUD_TOO_SLOW_NOTICE_MESSAGE,
      });
    }
  };

  const replayRecording = async (session: Session) => {
    const recorded = session.replayOf!;
    if (!(await activateAudio(session))) return;
    session.chunks = recorded.chunks;
    session.sampleRate = recorded.sampleRate;
    session.seconds = recorded.seconds;
    session.synthesisDone = true;
    session.complete = true;
    set({ phase: 'speaking' });
    enqueuePending(session);
    await session.player?.finish();
    session.playedToEnd = !session.cancelled;
  };

  const speak = async (session: Session) => {
    const { text, language, voice } = session.plan;

    if (!(await activateAudio(session))) return;

    const files = await fetchModel(session);
    if (!files || session.cancelled) return;

    const speaker = await speakerFor(voice);
    if (session.cancelled) return;

    set({ phase: 'preparing' });
    session.module = await createReverbTextToSpeech(files);
    if (session.cancelled) return;

    const { readAloudSpeed, readAloudQuality, readAloudSpeedByConfig } =
      useSettingsStore.getState();
    session.speed = readAloudSpeed;
    session.quality = readAloudQuality;
    session.configKey = currentConfigKey();
    let mode: DeliveryMode = deliveryModeFor(
      readAloudSpeedByConfig[session.configKey]
    );
    if (mode === 'prepared') set({ phase: 'synthesizing' });

    const { opener, rest } = splitSpeechOpener(text);
    const segments = rest ? [opener, rest] : [opener];
    const segmentLengths = segments.map((segment) => segment.length);
    const factors: number[] = [];
    let announced = false;
    let chunksBefore = 0;
    let progress = 0;
    for (const [segmentIndex, segment] of segments.entries()) {
      if (session.cancelled) return;
      const isLastSegment = segmentIndex === segments.length - 1;
      let requestedAt = Date.now();
      let received = 0;
      for await (const chunk of session.module.synthesize(segment, {
        voice: speaker,
        language,
        speed: readAloudSpeed,
        sampling: { steps: READ_ALOUD_QUALITY_STEPS[readAloudQuality] },
      })) {
        if (session.cancelled) break;
        const computeSeconds = (Date.now() - requestedAt) / MS_PER_SECOND;
        let factor: number | null = null;
        if (chunk.duration > 0) {
          factor = computeSeconds / chunk.duration;
          factors.push(factor);
          set({ lastRealTimeFactor: factor });
        }
        received += 1;
        session.synthesisDone =
          isLastSegment && chunk.chunkIndex + 1 >= chunk.totalChunks;
        session.chunks.push(Float32Array.from(chunk.audio));
        session.sampleRate = chunk.sampleRate;
        session.seconds += chunk.duration;
        progress = Math.max(
          progress,
          synthesisFraction(
            segmentLengths,
            segmentIndex,
            chunk.chunkIndex,
            chunk.totalChunks
          )
        );
        set({ synthesisProgress: progress });

        if (mode === 'undecided' && factor !== null) {
          mode = modeForFactor(factor);
          if (mode === 'prepared') set({ phase: 'synthesizing' });
        }
        if (mode === 'streaming') {
          enqueuePending(session);
          if (!announced) {
            announced = true;
            set({ phase: 'speaking' });
          }
        }
        requestedAt = Date.now();
      }
      chunksBefore += received;
    }
    session.synthesisDone = true;
    if (session.cancelled) return;
    session.complete = true;
    const lastFactor = factors[factors.length - 1];
    if (lastFactor !== undefined) {
      console.log(
        `Read aloud real-time factor ${lastFactor.toFixed(2)} over ${chunksBefore} chunks`
      );
    }
    rememberSpeed(session, factors);
    if (mode !== 'streaming') {
      set({ phase: 'speaking', synthesisProgress: 1 });
      enqueuePending(session);
    }
    await session.player?.finish();
    session.playedToEnd = !session.cancelled && session.chunks.length > 0;
  };

  const watchForInterruptions = (session: Session) => {
    const interrupt = () => {
      cancel(session, { keep: true });
    };

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'background') interrupt();
    });
    const llm = useLLMStore.subscribe((state) => {
      if (readAloudBlockedByModel(state)) interrupt();
    });
    const stt = useSTTStore.subscribe((state) => {
      if (state.isDictating) interrupt();
      if (state.audioSessionOwner !== session.audioClaim) interrupt();
    });
    return () => {
      appState.remove();
      llm();
      stt();
    };
  };

  const run = async (session: Session) => {
    const unwatch = watchForInterruptions(session);
    try {
      await (session.replayOf ? replayRecording(session) : speak(session));
    } catch (error) {
      report(session, error);
    } finally {
      unwatch();
      await session.player?.stop();
      try {
        session.module?.dispose();
      } catch (error) {
        console.warn('Could not release the read-aloud model', error);
      }
      if (useSTTStore.getState().audioSessionOwner === session.audioClaim) {
        await AudioManager.setAudioSessionActivity(false).catch(() => {});
      }
      if (isCurrent(session)) {
        current = null;
        const kept = session.playedToEnd ? recordingOf(session) : null;
        recording = kept;
        set(kept ? finishedState(kept) : IDLE_STATE);
      }
    }
  };

  const begin = async (
    messageId: number,
    plan: ReadAloudPlan,
    replayOf: ReadAloudRecording | null
  ) => {
    recording = replayOf;
    const previous = windingDown;
    const session: Session = {
      messageId,
      plan,
      cancelled: false,
      fetching: false,
      player: null,
      module: null,
      audioClaim: useSTTStore.getState().claimAudioSession(),
      starved: false,
      synthesisDone: false,
      chunks: [],
      fed: 0,
      sampleRate: 0,
      seconds: 0,
      complete: false,
      playedToEnd: false,
      replayOf,
      configKey: currentConfigKey(),
      speed: useSettingsStore.getState().readAloudSpeed,
      quality: useSettingsStore.getState().readAloudQuality,
    };
    current = session;
    set({
      messageId,
      voice: plan.voice,
      phase: 'preparing',
      downloadProgress: 0,
      synthesisProgress: 0,
    });

    windingDown = previous.then(() => {
      if (session.cancelled) return;
      return run(session);
    });
    const thisRun = windingDown;
    await thisRun;
  };

  const startBlocked = (): boolean => {
    if (useSTTStore.getState().isDictating) {
      Toast.show({
        type: 'defaultToast',
        text1: READ_ALOUD_DICTATING_MESSAGE,
      });
      return true;
    }
    if (readAloudBlockedByModel(useLLMStore.getState()) || isCreatingVoice()) {
      Toast.show({ type: 'defaultToast', text1: READ_ALOUD_BUSY_MESSAGE });
      return true;
    }
    return false;
  };

  const replayPlan = (kept: ReadAloudRecording): ReadAloudPlan => ({
    text: kept.text,
    language: kept.language,
    voice: kept.voice,
  });

  return {
    ...IDLE_STATE,
    lastRealTimeFactor: null,

    getPlaybackFraction: () => {
      const session = current;
      if (!session?.player || session.seconds <= 0) return 0;
      return Math.min(1, session.player.elapsedSeconds() / session.seconds);
    },

    pause: async () => {
      const session = current;
      if (!session || get().phase !== 'speaking') return;
      set({ phase: 'paused' });
      await session.player?.pause();
    },

    resume: async () => {
      const session = current;
      if (!session || get().phase !== 'paused') return;
      if (session.starved && !session.synthesisDone) {
        set({ phase: 'buffering' });
      } else {
        set({ phase: 'speaking' });
      }
      await session.player?.resume();
    },

    stop: async () => {
      if (current) {
        await cancel(current);
      } else {
        recording = null;
        if (get().phase === 'finished') set(IDLE_STATE);
      }
      await windingDown;
    },

    replay: async () => {
      const kept = recording;
      if (current || !kept || get().phase !== 'finished') return;
      if (!isRecordingFresh(kept)) {
        recording = null;
        set(IDLE_STATE);
        return;
      }
      if (startBlocked()) return;
      await begin(kept.messageId, replayPlan(kept), kept);
    },

    toggle: async (messageId, plan) => {
      const speaking = current;
      const isSameReading =
        speaking?.messageId === messageId &&
        (messageId !== READ_ALOUD_PREVIEW_SLOT ||
          speaking.plan.voice === plan.voice);
      if (speaking && isSameReading) {
        await cancel(speaking);
        return;
      }
      if (speaking) cancel(speaking);
      if (startBlocked()) return;

      const kept = speaking ? null : recording;
      const canReplay =
        kept !== null &&
        kept.messageId === messageId &&
        kept.voice === plan.voice &&
        kept.text === plan.text &&
        isRecordingFresh(kept);
      await begin(messageId, plan, canReplay ? kept : null);
    },
  };
});
