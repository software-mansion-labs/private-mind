import { AppState, Platform } from 'react-native';
import Toast from 'react-native-toast-message';
import { AudioManager } from 'react-native-audio-api';
import type {
  ReverbDefaultVoiceName,
  ReverbLanguage,
  ReverbTextToSpeech,
  ReverbTtsModel,
} from 'react-native-executorch';
import { create } from 'zustand';
import { holdBackgroundUtilityUntil, useLLMStore } from './llmStore';
import { pauseModelDownloadsWhile } from './modelStore';
import { useSTTStore } from './sttStore';
import { createPcmPlayer, type PcmPlayer } from '../utils/read-aloud/pcmPlayer';
import { loadCustomVoice } from '../utils/read-aloud/custom-voice/customVoices';
import {
  chosenVoiceKey,
  isCustomVoiceKey,
  customVoiceId,
} from '../utils/read-aloud/readAloudVoices';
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
} from '../utils/read-aloud/readAloudDelivery';
import { currentEffectiveReadAloud } from '../utils/read-aloud/readAloudEffective';
import { splitSpeechOpener } from '../utils/read-aloud/speechOpener';
import { tryEstimateChunkSeconds } from '../utils/read-aloud/estimateSpeechSeconds';
import { playbackFractionOf } from '../utils/read-aloud/readAloudProgress';
import { loadVoiceReference } from '../utils/read-aloud/readAloudVoiceReference';
import {
  cancelReadAloudFetch,
  isReadAloudDownloaded,
  isReadAloudModelDownloaded,
  localReadAloudModel,
  remoteReadAloudBytes,
} from '../utils/read-aloud/readAloudModelFiles';
import type { ReadAloudPlan } from '../utils/read-aloud/readAloudPlan';
import {
  isOutOfSpaceError,
  shortfallBehind,
  showNotEnoughStorage,
} from '../utils/storageSpace';
import { useSettingsStore } from './settingsStore';
import { hasHeadroomFor } from '../utils/memoryHeadroom';
import {
  isUnsupportedCpuError,
  refuseOnUnsupportedCpu,
} from '../utils/cpuSupport';
import { createReverbTextToSpeech } from '../utils/gatedExecutorch';
import { UNSUPPORTED_CPU_REFUSAL } from '../constants/cpu-support';
import {
  READ_ALOUD_PREVIEW_SLOT,
  READ_ALOUD_PROGRESS_INTERVAL_MS,
  READ_ALOUD_QUALITY_STEPS,
  READ_ALOUD_CACHE_MAX_SECONDS,
  READ_ALOUD_WIND_DOWN_TIMEOUT_MS,
  MIN_CHUNKS_TO_RECORD_SPEED,
  PROGRESS_CAP_BEFORE_START,
  AUDIO_INTERRUPTION_BEGAN,
  AUDIO_ROUTE_LOST_REASON,
  STREAMING_MAX_REAL_TIME_FACTOR,
  REVERB_MAX_CHUNK_SECONDS,
  type ReadAloudQuality,
  type ReadAloudQualityChoice,
} from '../constants/read-aloud';
import {
  READ_ALOUD_BUSY_MESSAGE,
  READ_ALOUD_NO_MEMORY_MESSAGE,
  READ_ALOUD_DICTATING_MESSAGE,
  READ_ALOUD_FAILED_MESSAGE,
  READ_ALOUD_MODEL_DOWNLOAD_INCOMPLETE_MESSAGE,
  READ_ALOUD_MODEL_FILES_LABEL,
  READ_ALOUD_SLOW_NOTICE_MESSAGE,
  READ_ALOUD_TOO_SLOW_NOTICE_MESSAGE,
} from '../constants/copy/read-aloud';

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

export interface ReadAloudDownloadPrompt {
  messageId: number;
  plan: ReadAloudPlan;
}

export interface ReadAloudVoiceDownload {
  voice: string;
  progress: number;
}

export interface ReadAloudStore {
  messageId: number | null;
  voice: string | null;
  phase: ReadAloudPhase;
  downloadProgress: number;
  synthesisProgress: number;
  totalSeconds: number | null;
  creatingVoice: boolean;
  downloadPrompt: ReadAloudDownloadPrompt | null;
  voiceDownload: ReadAloudVoiceDownload | null;
  downloadVoice: (voice: string) => Promise<boolean>;
  cancelVoiceDownload: () => Promise<void>;
  setCreatingVoice: (creating: boolean) => void;
  toggle: (messageId: number, plan: ReadAloudPlan) => Promise<void>;
  listen: (messageId: number, plan: ReadAloudPlan) => Promise<void>;
  closeDownloadPrompt: () => void;
  forgetVoiceFiles: () => void;
  replay: () => Promise<void>;
  getPlaybackFraction: () => number;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  stop: () => Promise<void>;
  dismiss: () => Promise<void>;
}

interface DownloadProgress {
  voice: string;
  progress: number;
}

interface ModelDownload extends DownloadProgress {
  fetching: boolean;
  cancelled: boolean;
  files: Promise<ReverbTtsModel<ReverbDefaultVoiceName>>;
}

type DownloadPriority =
  'ahead-of-model-downloads' | 'alongside-model-downloads';

const ignoreProgress = () => {};

const PHASES_BEFORE_SOUND: readonly ReadAloudPhase[] = [
  'downloading',
  'preparing',
  'synthesizing',
];

const isBeforeSound = (phase: ReadAloudPhase) =>
  PHASES_BEFORE_SOUND.includes(phase);

const abandonment = () => {
  let abandon!: () => void;
  const abandoned = new Promise<null>((resolve) => {
    abandon = () => resolve(null);
  });
  return { abandoned, abandon };
};

interface CancelOptions {
  keep?: boolean;
}

interface Session {
  messageId: number;
  plan: ReadAloudPlan;
  cancelled: boolean;
  abandoned: Promise<null>;
  abandon: () => void;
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
  speed: number;
  quality: ReadAloudQuality;
  overlappedUtilityGeneration: boolean;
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

const currentChoiceKey = () => useSettingsStore.getState().readAloudQuality;

const isRecordingFresh = (recording: ReadAloudRecording): boolean => {
  const settings = useSettingsStore.getState();
  return (
    recording.speed === settings.readAloudSpeed &&
    recording.choiceKey === currentChoiceKey() &&
    recording.voice ===
      chosenVoiceKey(recording.language, settings.readAloudVoices)
  );
};

export const useReadAloudStore = create<ReadAloudStore>((set, get, store) => {
  let current: Session | null = null;
  let windingDown: Promise<void> = Promise.resolve();
  let recording: ReadAloudRecording | null = null;
  let download: ModelDownload | null = null;
  let watchedDownload: ModelDownload | null = null;
  let lastPublishedAt = Number.NEGATIVE_INFINITY;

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
    { keep = false }: CancelOptions = {}
  ): Promise<void> => {
    if (session.cancelled) return windingDown;
    session.cancelled = true;
    if (isCurrent(session)) {
      current = null;
      recording = keep ? recordingOf(session) : null;
      set(IDLE_STATE);
    }
    session.player?.stop();
    try {
      session.module?.synthesizeStop();
    } catch (error) {
      console.warn('Could not stop the read-aloud synthesis', error);
    }
    session.abandon();
    return windingDown;
  };

  const reportOutOfSpace = async (error: unknown) =>
    showNotEnoughStorage(
      READ_ALOUD_MODEL_FILES_LABEL,
      shortfallBehind(error, await remoteReadAloudBytes())
    );

  const report = (session: Session, error: unknown) => {
    if (session.cancelled) return;
    console.warn('Read aloud failed', error);
    if (isUnsupportedCpuError(error)) {
      Toast.show({ type: 'defaultToast', text1: UNSUPPORTED_CPU_REFUSAL });
      return;
    }
    if (isOutOfSpaceError(error)) {
      reportOutOfSpace(error);
      return;
    }
    Toast.show({ type: 'defaultToast', text1: READ_ALOUD_FAILED_MESSAGE });
  };

  const isWaitingFor = (tracked: DownloadProgress): boolean =>
    current !== null &&
    current.plan.voice === tracked.voice &&
    get().phase === 'downloading';

  const publishProgress = (tracked: DownloadProgress, progress: number) => {
    tracked.progress = progress;
    const shownInReading = isWaitingFor(tracked);
    const shownUpFront = watchedDownload === tracked;
    if (!shownInReading && !shownUpFront) return;
    const now = performance.now();
    if (now - lastPublishedAt < READ_ALOUD_PROGRESS_INTERVAL_MS) return;
    lastPublishedAt = now;
    set({
      ...(shownInReading && { downloadProgress: progress }),
      ...(shownUpFront && {
        voiceDownload: { voice: tracked.voice, progress },
      }),
    });
  };

  const ongoingDownloadOf = (voice: string): ModelDownload | null =>
    download?.voice === voice && !download.cancelled ? download : null;

  const fetchFilesOf = async (
    entry: Omit<ModelDownload, 'files'>,
    priority: DownloadPriority
  ) => {
    if (entry.cancelled) {
      throw new Error(READ_ALOUD_MODEL_DOWNLOAD_INCOMPLETE_MESSAGE);
    }
    const fetchFiles = () =>
      localReadAloudModel(entry.voice, (progress) =>
        publishProgress(entry, progress)
      );
    entry.fetching = true;
    try {
      if (priority === 'alongside-model-downloads') return await fetchFiles();
      return await pauseModelDownloadsWhile(fetchFiles);
    } finally {
      entry.fetching = false;
    }
  };

  const downloadOutlivingReadings = (
    voice: string,
    priority: DownloadPriority = 'ahead-of-model-downloads'
  ): ModelDownload => {
    const ongoing = ongoingDownloadOf(voice);
    if (ongoing) return ongoing;
    const earlier = download?.files.catch(() => null) ?? Promise.resolve();
    const entry = { voice, progress: 0, fetching: false, cancelled: false };
    const files = earlier
      .then(() => fetchFilesOf(entry, priority))
      .finally(() => {
        if (download === entry) download = null;
      });
    files.catch((error) =>
      console.warn('The read-aloud model download failed', error)
    );
    download = Object.assign(entry, { files });
    return download;
  };

  const fetchModelFiles = async (session: Session) => {
    const { voice } = session.plan;
    const joining = ongoingDownloadOf(voice) !== null;
    const downloaded = !joining && (await isReadAloudDownloaded(voice));
    if (session.cancelled) return null;
    if (downloaded) return await localReadAloudModel(voice, ignoreProgress);
    const entry = downloadOutlivingReadings(voice);
    lastPublishedAt = Number.NEGATIVE_INFINITY;
    set({ phase: 'downloading', downloadProgress: entry.progress });
    return await Promise.race([entry.files, session.abandoned]);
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
    if (session.overlappedUtilityGeneration) return;
    const { recordReadAloudSpeed } = useSettingsStore.getState();
    const chunkCount = [...factorsByQuality.values()].reduce(
      (total, factors) => total + factors.length,
      0
    );
    if (chunkCount < MIN_CHUNKS_TO_RECORD_SPEED) return;
    for (const [quality, factors] of factorsByQuality) {
      const factor = representativeFactor(factors);
      if (factor === null) continue;
      recordReadAloudSpeed(readAloudConfigKey(Platform.OS, quality), factor);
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
    files: NonNullable<Awaited<ReturnType<typeof fetchModelFiles>>>,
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
      qualityChoice,
      readAloudSpeedByConfig
    );
    session.configKey = readAloudConfigKey(Platform.OS, session.quality);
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
        maxChunkDuration: REVERB_MAX_CHUNK_SECONDS,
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
            const needed = check
              ? bufferSecondsNeededToStart(check)
              : Number.POSITIVE_INFINITY;
            const fraction = Number.isFinite(needed)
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
      const openerTooSlow =
        openerFactor !== null && openerFactor > STREAMING_MAX_REAL_TIME_FACTOR;
      if (segmentIndex === 0 && mayLowerQuality && openerTooSlow) {
        segmentQuality = 'fast';
        session.quality = 'fast';
        session.configKey = readAloudConfigKey(Platform.OS, 'fast');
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

  let readyVoice: {
    voice: string;
    files: NonNullable<Awaited<ReturnType<typeof fetchModelFiles>>>;
    speaker: Awaited<ReturnType<typeof speakerFor>>;
  } | null = null;

  const readyVoiceFor = async (session: Session) => {
    const { voice } = session.plan;
    if (readyVoice?.voice === voice) return readyVoice;
    const files = await fetchModelFiles(session);
    if (!files || session.cancelled) return null;
    const speaker = await speakerFor(voice);
    if (session.cancelled) return null;
    readyVoice = { voice, files, speaker };
    return readyVoice;
  };

  const speak = async (session: Session) => {
    await refuseOnUnsupportedCpu();
    const ready = await readyVoiceFor(session);
    if (!ready || session.cancelled) return;
    try {
      await synthesizeSpeech(session, ready.files, ready.speaker);
    } catch (error) {
      readyVoice = null;
      throw error;
    }
  };

  const noteUtilityRun = (
    session: Session,
    llm: ReturnType<typeof useLLMStore.getState>
  ) => {
    if (llm.isUtilityGenerating) session.overlappedUtilityGeneration = true;
  };

  const watchForInterruptions = (session: Session) => {
    const interrupt = () => {
      cancel(session, { keep: true });
    };

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'background') interrupt();
    });
    noteUtilityRun(session, useLLMStore.getState());
    const llm = useLLMStore.subscribe((state) => {
      noteUtilityRun(session, state);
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

  const firstSoundOf = (messageId: number) =>
    new Promise<void>((resolve) => {
      const unsubscribe = store.subscribe((state) => {
        if (state.messageId === messageId && isBeforeSound(state.phase)) {
          return;
        }
        unsubscribe();
        resolve();
      });
    });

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
      ...abandonment(),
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
      speed: useSettingsStore.getState().readAloudSpeed,
      quality: effective.quality,
      overlappedUtilityGeneration: false,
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

    holdBackgroundUtilityUntil(firstSoundOf(messageId));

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
    if (
      readAloudBlockedByModel(useLLMStore.getState()) ||
      get().creatingVoice
    ) {
      Toast.show({ type: 'defaultToast', text1: READ_ALOUD_BUSY_MESSAGE });
      return true;
    }
    return false;
  };

  const voiceLoadBlocked = (): boolean => {
    if (hasHeadroomFor('readAloud')) return false;
    Toast.show({
      type: 'defaultToast',
      text1: READ_ALOUD_NO_MEMORY_MESSAGE,
    });
    return true;
  };

  const replayPlan = (kept: ReadAloudRecording): ReadAloudPlan => ({
    text: kept.text,
    language: kept.language,
    voice: kept.voice,
  });

  return {
    ...IDLE_STATE,
    creatingVoice: false,
    downloadPrompt: null,
    voiceDownload: null,

    downloadVoice: async (voice) => {
      let entry: ModelDownload | null = null;
      try {
        await refuseOnUnsupportedCpu();
        const joining = ongoingDownloadOf(voice) !== null;
        if (!joining && (await isReadAloudDownloaded(voice))) return true;
        entry = downloadOutlivingReadings(voice, 'alongside-model-downloads');
        watchedDownload = entry;
        lastPublishedAt = Number.NEGATIVE_INFINITY;
        set({ voiceDownload: { voice, progress: entry.progress } });
        await entry.files;
        return true;
      } catch (error) {
        if (!entry?.cancelled && isOutOfSpaceError(error)) {
          reportOutOfSpace(error);
        }
        return false;
      } finally {
        if (entry && watchedDownload === entry) {
          watchedDownload = null;
          set({ voiceDownload: null });
        }
      }
    },

    cancelVoiceDownload: async () => {
      const entry = watchedDownload;
      if (!entry) return;
      watchedDownload = null;
      set({ voiceDownload: null });
      if (isWaitingFor(entry)) return;
      entry.cancelled = true;
      await cancelReadAloudFetch(entry.voice, () => entry.fetching);
    },

    setCreatingVoice: (creating) => set({ creatingVoice: creating }),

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
        await cancel(current, { keep: true });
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

    listen: async (messageId, plan) => {
      if (startBlocked()) return;
      const downloading = ongoingDownloadOf(plan.voice) !== null;
      if (!downloading && !(await isReadAloudModelDownloaded())) {
        set({ downloadPrompt: { messageId, plan } });
        return;
      }
      await get().toggle(messageId, plan);
    },

    closeDownloadPrompt: () => set({ downloadPrompt: null }),

    forgetVoiceFiles: () => {
      readyVoice = null;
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
      if (!canReplay && voiceLoadBlocked()) return;
      await begin(messageId, plan, canReplay ? kept : null);
    },
  };
});
