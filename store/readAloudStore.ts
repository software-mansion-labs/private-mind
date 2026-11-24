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
  bufferSecondsNeededToStart,
  canStartPlayback,
  expectedChunkFactor,
  effectiveReadAloudQuality,
  isUsableFactor,
  remainingChunkSeconds,
  readAloudConfigKey,
  representativeFactor,
  synthesisFraction,
} from '../utils/readAloudDelivery';
import {
  blockAlternativeEngine,
  currentEffectiveReadAloud,
} from '../utils/readAloudEffective';
import { splitSpeechOpener } from '../utils/speechOpener';
import { tryEstimateChunkSeconds } from '../utils/estimateSpeechSeconds';
import { isEngineFault } from '../utils/readAloudEngines';
import { playbackFractionOf } from '../utils/readAloudProgress';
import { loadVoiceReference } from '../utils/readAloudVoiceReference';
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
  READ_ALOUD_ENGINE_TRIAL_MESSAGE,
  READ_ALOUD_WIND_DOWN_TIMEOUT_MS,
  OPENER_MAX_REAL_TIME_FACTOR,
  MIN_CHUNKS_TO_RECORD_SPEED,
  PROGRESS_CAP_BEFORE_START,
  AUDIO_INTERRUPTION_BEGAN,
  AUDIO_ROUTE_LOST_REASON,
  STREAMING_MAX_REAL_TIME_FACTOR,
  type ReadAloudEngine,
  READ_ALOUD_SLOW_NOTICE_MESSAGE,
  READ_ALOUD_TOO_SLOW_NOTICE_MESSAGE,
  type ReadAloudQuality,
  type ReadAloudQualityChoice,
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
  choiceKey: string;
  sampleRate: number;
  chunks: Float32Array<ArrayBuffer>[];
  seconds: number;
}

export const READ_ALOUD_FAILED_MESSAGE =
  'Could not play this answer. Try again.';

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
  totalSeconds: number | null;
  toggle: (messageId: number, plan: ReadAloudPlan) => Promise<void>;
  replay: () => Promise<void>;
  getPlaybackFraction: () => number;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  stop: () => Promise<void>;
  dismiss: () => Promise<void>;
}

interface CancelOptions {
  keep?: boolean;
  stayVisible?: boolean;
}

interface Session {
  messageId: number;
  plan: ReadAloudPlan;
  cancelled: boolean;
  fetching: boolean;
  player: PcmPlayer | null;
  module: ReverbTextToSpeech<ReverbDefaultVoiceName> | null;
  audioClaim: number;
  audioActive: boolean;
  starved: boolean;
  synthesisDone: boolean;
  chunks: Float32Array<ArrayBuffer>[];
  fed: number;
  sampleRate: number;
  seconds: number;
  estimatedSeconds: number | null;
  shownFraction: number;
  complete: boolean;
  playedToEnd: boolean;
  replayOf: ReadAloudRecording | null;
  configKey: string;
  choiceKey: string;
  qualityChoice: ReadAloudQualityChoice;
  engine: ReadAloudEngine;
  trialEngine: boolean;
  speed: number;
  quality: ReadAloudQuality;
}

const IDLE_STATE = {
  messageId: null,
  voice: null,
  phase: 'idle' as ReadAloudPhase,
  downloadProgress: 0,
  synthesisProgress: 0,
  totalSeconds: null as number | null,
};

const MS_PER_SECOND = 1000;

const addSeconds = (total: number, seconds: number) => total + seconds;

const waitAtMost = async (work: Promise<unknown>, limitMs: number) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, limitMs);
  });
  try {
    await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
};

const currentChoiceKey = () => {
  const { readAloudEngine, readAloudQuality } = useSettingsStore.getState();
  return `${readAloudEngine}:${readAloudQuality}`;
};

const isRecordingFresh = (recording: ReadAloudRecording): boolean => {
  const settings = useSettingsStore.getState();
  return (
    recording.speed === settings.readAloudSpeed &&
    recording.choiceKey === currentChoiceKey() &&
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
      choiceKey: session.choiceKey,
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
    totalSeconds: kept.seconds,
  });

  const cancel = (
    session: Session,
    { keep = false, stayVisible = true }: CancelOptions = {}
  ): Promise<void> => {
    if (session.cancelled) return windingDown;
    session.cancelled = true;
    if (isCurrent(session)) {
      current = null;
      const kept = keep ? recordingOf(session) : null;
      recording = kept;
      set(kept && stayVisible ? finishedState(kept) : IDLE_STATE);
    }
    session.player?.stop();
    try {
      session.module?.synthesizeStop();
    } catch (error) {
      console.warn('Could not stop the read-aloud synthesis', error);
    }
    if (session.fetching) {
      cancelReadAloudFetch(
        session.plan.voice,
        () => session.fetching,
        false,
        session.engine
      );
    }
    return windingDown;
  };

  const report = (session: Session, error: unknown) => {
    if (session.cancelled) return;
    console.warn('Read aloud failed', error);
    if (isOutOfSpaceError(error)) {
      showNotEnoughStorage(
        READ_ALOUD_MODEL_FILES_LABEL,
        shortfallBehind(error, readAloudDownloadBytes(false, session.engine))
      );
      return;
    }
    Toast.show({ type: 'defaultToast', text1: READ_ALOUD_FAILED_MESSAGE });
  };

  const fetchModelFiles = async (session: Session) => {
    const { voice } = session.plan;
    const downloaded = await isReadAloudDownloaded(
      voice,
      false,
      session.engine
    );
    if (session.cancelled) return null;

    let lastPublishedAt = Number.NEGATIVE_INFINITY;
    const publish = (progress: number) => {
      if (session.cancelled) return;
      const now = performance.now();
      if (now - lastPublishedAt < READ_ALOUD_PROGRESS_INTERVAL_MS) return;
      lastPublishedAt = now;
      set({ downloadProgress: progress });
    };

    const load = () =>
      localReadAloudModel(voice, publish, false, session.engine);
    session.fetching = true;
    try {
      if (downloaded) return await load();
      set({ phase: 'downloading', downloadProgress: 0 });
      return await pauseModelDownloadsWhile(load);
    } finally {
      session.fetching = false;
    }
  };

  const announceEngineTrial = () => {
    const settings = useSettingsStore.getState();
    if (settings.readAloudEngineTrialNoticeShown) return;
    settings.markReadAloudEngineTrialNoticeShown();
    Toast.show({
      type: 'defaultToast',
      text1: READ_ALOUD_ENGINE_TRIAL_MESSAGE,
    });
  };

  const settleOnEffective = (session: Session) => {
    const effective = currentEffectiveReadAloud();
    session.engine = effective.engine;
    session.trialEngine = effective.isTrial;
  };

  const fetchModel = async (session: Session) => {
    if (!session.trialEngine) return fetchModelFiles(session);
    announceEngineTrial();
    let files = null;
    let failure: unknown = null;
    try {
      files = await fetchModelFiles(session);
    } catch (error) {
      failure = error;
    }
    if (files) return files;
    if (session.cancelled) return null;
    blockAlternativeEngine();
    if (isOutOfSpaceError(failure)) report(session, failure);
    settleOnEffective(session);
    return fetchModelFiles(session);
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
    if (session.cancelled) return false;
    if (session.audioActive) return true;
    session.audioActive = true;
    AudioManager.setAudioSessionOptions({
      iosCategory: 'playback',
      iosMode: 'spokenAudio',
    });
    await AudioManager.setAudioSessionActivity(true);
    return !session.cancelled;
  };

  const startPlayback = async (session: Session) => {
    if (!(await activateAudio(session))) return false;
    enqueuePending(session);
    return true;
  };

  const announceVerdict = (session: Session) => {
    if (session.messageId === READ_ALOUD_PREVIEW_SLOT) return;
    const settings = useSettingsStore.getState();
    const { verdict } = currentEffectiveReadAloud();
    if (verdict === 'slow' && !settings.readAloudSlowNoticeShown) {
      settings.markReadAloudSlowNoticeShown();
      Toast.show({
        type: 'defaultToast',
        text1: READ_ALOUD_SLOW_NOTICE_MESSAGE,
      });
    }
    const turnedOff = verdict === 'too-slow' && !settings.readAloudUseAnyway;
    if (turnedOff && !settings.readAloudTooSlowNoticeShown) {
      settings.markReadAloudTooSlowNoticeShown();
      Toast.show({
        type: 'defaultToast',
        text1: READ_ALOUD_TOO_SLOW_NOTICE_MESSAGE,
      });
    }
  };

  const rememberSpeeds = (
    session: Session,
    factorsByQuality: Map<ReadAloudQuality, number[]>
  ) => {
    const { recordReadAloudSpeed } = useSettingsStore.getState();
    const chunkCount = [...factorsByQuality.values()].reduce(
      (total, factors) => total + factors.length,
      0
    );
    if (chunkCount < MIN_CHUNKS_TO_RECORD_SPEED) return;
    for (const [quality, factors] of factorsByQuality) {
      const factor = representativeFactor(factors);
      if (factor === null) continue;
      recordReadAloudSpeed(
        readAloudConfigKey(Platform.OS, session.engine, quality),
        factor
      );
    }
    announceVerdict(session);
  };

  const replayRecording = async (session: Session) => {
    const recorded = session.replayOf!;
    session.chunks = recorded.chunks;
    session.sampleRate = recorded.sampleRate;
    session.seconds = recorded.seconds;
    session.synthesisDone = true;
    session.complete = true;
    if (!(await startPlayback(session))) return;
    set({ phase: 'speaking', totalSeconds: recorded.seconds });
    await session.player?.finish();
    session.playedToEnd = !session.cancelled;
  };

  const synthesizeSpeech = async (
    session: Session,
    files: NonNullable<Awaited<ReturnType<typeof fetchModel>>>,
    speaker: Awaited<ReturnType<typeof speakerFor>>
  ) => {
    const { text, language } = session.plan;
    set({ phase: 'preparing' });
    session.module = await createReverbTextToSpeech(files);
    if (session.cancelled) return;

    const { readAloudSpeedByConfig } = useSettingsStore.getState();
    const { speed, qualityChoice } = session;
    session.quality = effectiveReadAloudQuality(
      Platform.OS,
      session.engine,
      qualityChoice,
      readAloudSpeedByConfig
    );
    session.configKey = readAloudConfigKey(
      Platform.OS,
      session.engine,
      session.quality
    );
    const openerLimit =
      readAloudSpeedByConfig[session.configKey] === undefined
        ? OPENER_MAX_REAL_TIME_FACTOR
        : STREAMING_MAX_REAL_TIME_FACTOR;
    const mayLowerQuality =
      qualityChoice === 'auto' && session.quality === 'balanced';
    const { opener, rest } = splitSpeechOpener(text);
    const segments = rest ? [opener, rest] : [opener];
    const segmentLengths = segments.map((segment) => segment.length);
    const reference = await loadVoiceReference(files, speaker);
    if (session.cancelled) return;
    const chunkEstimates = reference
      ? tryEstimateChunkSeconds({ segments, voice: reference, speed })
      : null;
    if (chunkEstimates) {
      session.estimatedSeconds = chunkEstimates.flat().reduce(addSeconds, 0);
      set({ totalSeconds: session.estimatedSeconds });
    }
    const factorsByQuality = new Map<ReadAloudQuality, number[]>();
    const readingFactors: number[] = [];
    let segmentQuality = session.quality;
    let playing = false;
    let progress = 0;
    for (const [segmentIndex, segment] of segments.entries()) {
      if (session.cancelled) return;
      const isLastSegment = segmentIndex === segments.length - 1;
      const segmentFactors = factorsByQuality.get(segmentQuality) ?? [];
      factorsByQuality.set(segmentQuality, segmentFactors);
      let requestedAt = performance.now();
      let segmentSeconds = 0;
      for await (const chunk of session.module.synthesize(segment, {
        voice: speaker,
        language,
        speed,
        sampling: { steps: READ_ALOUD_QUALITY_STEPS[segmentQuality] },
      })) {
        if (session.cancelled) break;
        const computeSeconds =
          (performance.now() - requestedAt) / MS_PER_SECOND;
        const measured = computeSeconds / chunk.duration;
        if (chunk.duration > 0 && isUsableFactor(measured)) {
          readingFactors.push(measured);
          segmentFactors.push(measured);
        }
        const isLastChunk =
          isLastSegment && chunk.chunkIndex + 1 >= chunk.totalChunks;
        session.synthesisDone = isLastChunk;
        session.chunks.push(Float32Array.from(chunk.audio));
        session.sampleRate = chunk.sampleRate;
        session.seconds += chunk.duration;
        segmentSeconds += chunk.duration;

        if (playing) {
          if (!(await startPlayback(session))) break;
        } else {
          const factor = expectedChunkFactor(
            useSettingsStore.getState().readAloudSpeedByConfig[
              session.configKey
            ],
            readingFactors
          );
          const remaining = chunkEstimates
            ? remainingChunkSeconds(
                chunkEstimates,
                {
                  segmentIndex,
                  chunkIndex: chunk.chunkIndex,
                  totalChunks: chunk.totalChunks,
                },
                segmentSeconds
              )
            : null;
          const check =
            factor === null
              ? null
              : {
                  bufferedSeconds: session.seconds,
                  remainingSeconds: remaining,
                  factor,
                };
          if (isLastChunk || (check && canStartPlayback(check))) {
            playing = true;
            if (!(await startPlayback(session))) break;
            set({ phase: 'speaking', synthesisProgress: 1 });
          } else {
            const needed = check ? bufferSecondsNeededToStart(check) : null;
            const fraction = needed
              ? session.seconds / needed
              : synthesisFraction(
                  segmentLengths,
                  segmentIndex,
                  chunk.chunkIndex,
                  chunk.totalChunks
                );
            progress = Math.max(
              progress,
              Math.min(fraction, PROGRESS_CAP_BEFORE_START)
            );
            set({ phase: 'synthesizing', synthesisProgress: progress });
          }
        }
        requestedAt = performance.now();
      }
      const openerFactor = representativeFactor(segmentFactors);
      const openerTooSlow = openerFactor !== null && openerFactor > openerLimit;
      if (segmentIndex === 0 && mayLowerQuality && openerTooSlow) {
        segmentQuality = 'fast';
        session.quality = 'fast';
        session.configKey = readAloudConfigKey(
          Platform.OS,
          session.engine,
          'fast'
        );
      }
    }
    session.synthesisDone = true;
    if (session.cancelled) return;
    session.complete = true;
    set({ totalSeconds: session.seconds });
    rememberSpeeds(session, factorsByQuality);
    if (!playing) {
      if (!(await startPlayback(session))) return;
      set({ phase: 'speaking', synthesisProgress: 1 });
    }
    await session.player?.finish();
    session.playedToEnd = !session.cancelled && session.chunks.length > 0;
  };

  const releaseModule = (session: Session) => {
    try {
      session.module?.dispose();
    } catch (error) {
      console.warn('Could not release the read-aloud model', error);
    }
    session.module = null;
  };

  const failOver = (session: Session, error: unknown): boolean => {
    if (session.cancelled || !isEngineFault(error)) return false;
    if (session.chunks.length > 0) return false;
    const settings = useSettingsStore.getState();
    const failedEngine = session.engine;
    if (
      Platform.OS !== 'android' ||
      settings.readAloudEngine !== 'auto' ||
      failedEngine === 'auto'
    ) {
      return false;
    }
    console.warn('Read-aloud engine failed', failedEngine, error);
    settings.markReadAloudEngineFailed(failedEngine);
    releaseModule(session);
    if (currentEffectiveReadAloud().verdict === 'unusable') return false;
    settleOnEffective(session);
    return session.engine !== failedEngine;
  };

  const speak = async (session: Session) => {
    for (;;) {
      const files = await fetchModel(session);
      if (!files || session.cancelled) return;
      const speaker = await speakerFor(session.plan.voice);
      if (session.cancelled) return;
      try {
        await synthesizeSpeech(session, files, speaker);
        return;
      } catch (error) {
        if (!failOver(session, error)) throw error;
      }
    }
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
    const interruption = AudioManager.addSystemEventListener(
      'interruption',
      (event) => {
        if (event.type === AUDIO_INTERRUPTION_BEGAN) interrupt();
      }
    );
    const route = AudioManager.addSystemEventListener(
      'routeChange',
      (event) => {
        if (event.reason === AUDIO_ROUTE_LOST_REASON) interrupt();
      }
    );
    return () => {
      appState.remove();
      llm();
      stt();
      interruption?.remove();
      route?.remove();
    };
  };

  const isStartRefused = (session: Session): boolean => {
    const stt = useSTTStore.getState();
    return (
      stt.isDictating ||
      stt.audioSessionOwner !== session.audioClaim ||
      readAloudBlockedByModel(useLLMStore.getState())
    );
  };

  const run = async (session: Session) => {
    if (isStartRefused(session)) {
      cancel(session, { keep: true });
      return;
    }
    const unwatch = watchForInterruptions(session);
    try {
      await (session.replayOf ? replayRecording(session) : speak(session));
    } catch (error) {
      report(session, error);
    } finally {
      unwatch();
      if (session.player) {
        await waitAtMost(
          session.player.stop(),
          READ_ALOUD_WIND_DOWN_TIMEOUT_MS
        );
      }
      try {
        session.module?.dispose();
      } catch (error) {
        console.warn('Could not release the read-aloud model', error);
      }
      const ownsSession =
        useSTTStore.getState().audioSessionOwner === session.audioClaim;
      if (session.audioActive && ownsSession) {
        await waitAtMost(
          AudioManager.setAudioSessionActivity(false).catch(() => {}),
          READ_ALOUD_WIND_DOWN_TIMEOUT_MS
        );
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
    const effective = currentEffectiveReadAloud();
    const previous = windingDown;
    const session: Session = {
      messageId,
      plan,
      cancelled: false,
      fetching: false,
      player: null,
      module: null,
      audioClaim: useSTTStore.getState().claimAudioSession(),
      audioActive: false,
      starved: false,
      synthesisDone: false,
      chunks: [],
      fed: 0,
      sampleRate: 0,
      seconds: 0,
      estimatedSeconds: null,
      shownFraction: 0,
      complete: false,
      playedToEnd: false,
      replayOf,
      configKey: effective.configKey,
      choiceKey: currentChoiceKey(),
      qualityChoice: useSettingsStore.getState().readAloudQuality,
      engine: effective.engine,
      trialEngine: effective.isTrial,
      speed: useSettingsStore.getState().readAloudSpeed,
      quality: effective.quality,
    };
    current = session;
    set({
      messageId,
      voice: plan.voice,
      phase: 'preparing',
      downloadProgress: 0,
      synthesisProgress: 0,
      totalSeconds: null,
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

    getPlaybackFraction: () => {
      const session = current;
      if (!session?.player) return 0;
      session.shownFraction = playbackFractionOf({
        elapsed: session.player.elapsedSeconds(),
        estimatedSeconds: session.estimatedSeconds,
        producedSeconds: session.seconds,
        complete: session.complete,
        previous: session.shownFraction,
      });
      return session.shownFraction;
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

    dismiss: async () => {
      if (current) {
        await cancel(current, { keep: true, stayVisible: false });
      } else if (get().phase === 'finished') {
        set(IDLE_STATE);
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
        await cancel(speaking, { keep: true });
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
