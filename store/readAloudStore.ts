import { AppState } from 'react-native';
import Toast from 'react-native-toast-message';
import { AudioManager } from 'react-native-audio-api';
import {
  createReverbTextToSpeech,
  type ReverbDefaultVoiceName,
  type ReverbTextToSpeech,
} from 'react-native-executorch';
import { create } from 'zustand';
import { useLLMStore } from './llmStore';
import { pauseModelDownloadsWhile } from './modelStore';
import { useSTTStore } from './sttStore';
import { createPcmPlayer, type PcmPlayer } from '../utils/pcmPlayer';
import { loadCustomVoice } from '../utils/customVoices';
import { isCustomVoiceKey, customVoiceId } from '../utils/readAloudVoices';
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
} from '../constants/read-aloud';

export type ReadAloudPhase =
  'idle' | 'downloading' | 'preparing' | 'speaking' | 'buffering' | 'paused';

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
  chunkIndex: number;
  totalChunks: number;
  hasBuffered: boolean;
  lastRealTimeFactor: number | null;
  toggle: (messageId: number, plan: ReadAloudPlan) => Promise<void>;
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
}

const IDLE_STATE = {
  messageId: null,
  voice: null,
  phase: 'idle' as ReadAloudPhase,
  downloadProgress: 0,
  chunkIndex: 0,
  totalChunks: 0,
  hasBuffered: false,
};

const MS_PER_SECOND = 1000;

export const useReadAloudStore = create<ReadAloudStore>((set, get) => {
  let current: Session | null = null;
  let windingDown: Promise<void> = Promise.resolve();

  const isCurrent = (session: Session) => current === session;

  const cancel = (session: Session): Promise<void> => {
    if (session.cancelled) return windingDown;
    session.cancelled = true;
    if (isCurrent(session)) {
      current = null;
      set(IDLE_STATE);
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
    set({ phase: 'buffering', hasBuffered: true });
  };

  const feed = (session: Session) => {
    session.starved = false;
    if (!isCurrent(session) || get().phase !== 'buffering') return;
    set({ phase: 'speaking' });
  };

  const speak = async (session: Session) => {
    const { text, language, voice } = session.plan;

    AudioManager.setAudioSessionOptions({
      iosCategory: 'playback',
      iosMode: 'spokenAudio',
    });
    await AudioManager.setAudioSessionActivity(true);
    if (session.cancelled) return;

    const files = await fetchModel(session);
    if (!files || session.cancelled) return;

    const speaker = await speakerFor(voice);
    if (session.cancelled) return;

    set({ phase: 'preparing' });
    session.module = await createReverbTextToSpeech(files);
    if (session.cancelled) return;

    const { readAloudSpeed, readAloudQuality } = useSettingsStore.getState();
    const { opener, rest } = splitSpeechOpener(text);
    const segments = rest ? [opener, rest] : [opener];
    let announced = false;
    let chunksBefore = 0;
    let lastFactor: number | null = null;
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
        if (chunk.duration > 0) {
          lastFactor = computeSeconds / chunk.duration;
          set({ lastRealTimeFactor: lastFactor });
        }
        received += 1;
        const totalChunks =
          chunksBefore + chunk.totalChunks + (isLastSegment ? 0 : 1);
        session.synthesisDone =
          isLastSegment && chunk.chunkIndex + 1 >= chunk.totalChunks;
        set({ chunkIndex: chunksBefore + chunk.chunkIndex, totalChunks });
        session.player ??= createPcmPlayer(chunk.sampleRate, {
          onStarved: () => starve(session),
          onFed: () => feed(session),
        });
        session.player.enqueue(chunk.audio);
        requestedAt = Date.now();
        if (announced) continue;
        announced = true;
        set({ phase: 'speaking' });
      }
      chunksBefore += received;
    }
    session.synthesisDone = true;
    if (session.cancelled) return;
    if (lastFactor !== null) {
      console.log(
        `Read aloud real-time factor ${lastFactor.toFixed(2)} over ${chunksBefore} chunks`
      );
    }
    await session.player?.finish();
  };

  const watchForInterruptions = (session: Session) => {
    const interrupt = () => {
      cancel(session);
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
      await speak(session);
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
        set(IDLE_STATE);
      }
    }
  };

  return {
    ...IDLE_STATE,
    lastRealTimeFactor: null,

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
        set({ phase: 'buffering', hasBuffered: true });
      } else {
        set({ phase: 'speaking' });
      }
      await session.player?.resume();
    },

    stop: async () => {
      if (current) await cancel(current);
      await windingDown;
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
      if (useSTTStore.getState().isDictating) {
        Toast.show({
          type: 'defaultToast',
          text1: READ_ALOUD_DICTATING_MESSAGE,
        });
        return;
      }
      if (
        readAloudBlockedByModel(useLLMStore.getState()) ||
        isCreatingVoice()
      ) {
        Toast.show({ type: 'defaultToast', text1: READ_ALOUD_BUSY_MESSAGE });
        return;
      }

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
      };
      current = session;
      set({
        messageId,
        voice: plan.voice,
        phase: 'preparing',
        downloadProgress: 0,
      });

      windingDown = previous.then(() => {
        if (session.cancelled) return;
        return run(session);
      });
      const thisRun = windingDown;
      await thisRun;
    },
  };
});
