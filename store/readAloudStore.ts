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
import { useLLMStore } from './llmStore';
import { pauseModelDownloadsWhile } from './modelStore';
import { liveVoice } from '../utils/live-mode/liveVoice';
import { saveLiveTestSound } from '../utils/live-mode/scriptedSource';
import { chunkSoundShape, markLive } from '../utils/live-mode/liveTrace';
import { liveModeIsOn } from '../utils/live-mode/spokenStyle';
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
  liveSpeedConfigKey,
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
import {
  readAloudPlanFor,
  type ReadAloudPlan,
} from '../utils/read-aloud/readAloudPlan';
import {
  liveQualityFor,
  nextLiveSegment,
  openerForSpeed,
  type LiveOpener,
} from '../utils/read-aloud/liveSpeech';
import {
  createWorkletRuntime,
  type WorkletRuntime,
} from 'react-native-worklets';
import {
  holdSpeechSynthesisGate,
  releaseSpeechSynthesisGate,
} from '../utils/read-aloud/speechSynthesisGate';
import {
  isOutOfSpaceError,
  shortfallBehind,
  showNotEnoughStorage,
} from '../utils/storageSpace';
import { useSettingsStore } from './settingsStore';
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
  READ_ALOUD_LIVE_SLOT,
  REVERB_MAX_CHUNK_SECONDS,
  type ReadAloudQuality,
  type ReadAloudQualityChoice,
} from '../constants/read-aloud';
import {
  READ_ALOUD_BUSY_MESSAGE,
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
  prewarmLive: () => Promise<void>;
  releaseLive: () => void;
  beginLive: (stillWanted: () => boolean) => Promise<boolean>;
  feedLive: (content: string) => void;
  closeLive: (answer: { id: number; content: string } | null) => boolean;
  readWrittenAnswer: (answer: { id: number; content: string }) => Promise<void>;
  listen: (messageId: number, plan: ReadAloudPlan) => Promise<void>;
  closeDownloadPrompt: () => void;
  replay: () => Promise<void>;
  getPlaybackFraction: () => number;
  getElapsedSeconds: () => number;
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

const abandonment = () => {
  let abandon!: () => void;
  const abandoned = new Promise<null>((resolve) => {
    abandon = () => resolve(null);
  });
  return { abandoned, abandon };
};

interface LiveFeed {
  content: string;
  answerComplete: boolean;
  spokenCharacters: number;
  spokenText: string;
  wake: (() => void) | null;
  opener: LiveOpener;
}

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
  live: LiveFeed | null;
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
const BROKEN_SEGMENT_RETRIES = 6;
const SAME_SEED_RETRIES = 3;
const SEED_RANGE = 0x100000000;
let speechRuntime: WorkletRuntime | null = null;
const readAloudRuntime = () => {
  speechRuntime ??= createWorkletRuntime({ name: 'ReadAloudRuntime' });
  return speechRuntime;
};
const LIVE_OPENING_LANGUAGE = 'en';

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

export const useReadAloudStore = create<ReadAloudStore>((set, get) => {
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

  let liveStoppedBeforeAnswerEnded = false;

  const cancel = (
    session: Session,
    { keep = false }: CancelOptions = {}
  ): Promise<void> => {
    if (session.cancelled) return windingDown;
    session.cancelled = true;
    if (session.live && !session.live.answerComplete) {
      liveStoppedBeforeAnswerEnded = true;
    }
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

  let warmReverb: {
    key: string;
    module: Promise<ReverbTextToSpeech<ReverbDefaultVoiceName>>;
  } | null = null;
  let lastLiveFactor: number | null = null;
  const knownLiveFactor = (): number | null =>
    useSettingsStore.getState().readAloudSpeedByConfig[
      liveSpeedConfigKey(Platform.OS)
    ] ?? lastLiveFactor;
  const warmReverbFor = async (
    files: NonNullable<Awaited<ReturnType<typeof fetchModelFiles>>>
  ) => {
    const key = JSON.stringify(files);
    if (warmReverb?.key === key) return await warmReverb.module;
    markLive(`release:key:${warmReverb ? 'changed' : 'none'}`);
    releaseWarmReverb();
    const module = createReverbTextToSpeech(files, readAloudRuntime());
    warmReverb = { key, module };
    module.catch(() => {
      if (warmReverb?.module === module) warmReverb = null;
    });
    return await module;
  };
  const releaseWarmReverb = () => {
    const released = warmReverb?.module;
    warmReverb = null;
    readyVoice = null;
    released?.then((module) => module.dispose()).catch(() => {});
  };

  const synthesizeSpeech = async (
    session: Session,
    files: NonNullable<Awaited<ReturnType<typeof fetchModelFiles>>>,
    speaker: Awaited<ReturnType<typeof speakerFor>>
  ) => {
    const { text, language } = session.plan;
    set({ phase: 'preparing' });
    session.module = await warmReverbFor(files);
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

  const nextSegmentOf = async (
    session: Session,
    live: LiveFeed
  ): Promise<string | null> => {
    for (;;) {
      if (session.cancelled) return null;
      const plan = readAloudPlanFor(
        { role: 'assistant', content: live.content },
        useSettingsStore.getState().readAloudVoices
      );
      const continuesSpoken = plan?.text.startsWith(live.spokenText) ?? false;
      const segment =
        plan && continuesSpoken
          ? nextLiveSegment(
              plan.text,
              live.spokenCharacters,
              live.answerComplete,
              live.opener
            )
          : null;
      if (plan && segment) {
        const isOpening = live.spokenCharacters === 0;
        live.spokenCharacters = segment.spokenCharacters;
        live.spokenText = plan.text.slice(0, segment.spokenCharacters);
        session.plan = isOpening ? plan : { ...session.plan, text: plan.text };
        return segment.text;
      }
      if (live.answerComplete) return null;
      const woken = new Promise<void>((resolve) => {
        live.wake = resolve;
      });
      await Promise.race([woken, session.abandoned]);
    }
  };

  let readyVoice: {
    voice: string;
    files: NonNullable<Awaited<ReturnType<typeof fetchModelFiles>>>;
    speaker: Awaited<ReturnType<typeof speakerFor>>;
  } | null = null;
  const readyVoiceFor = async (session: Session, voice: string) => {
    if (readyVoice?.voice === voice) return readyVoice;
    markLive(`voiceMiss:${readyVoice?.voice ?? 'none'}:${voice}`);
    const files = await fetchModelFiles(session);
    if (!files) return null;
    const speaker = await speakerFor(voice);
    readyVoice = { voice, files, speaker };
    return readyVoice;
  };

  const speakLive = async (session: Session, live: LiveFeed) => {
    await refuseOnUnsupportedCpu();
    const awaitedVoice = session.plan.voice;
    markLive('speakLive');
    let ready = await readyVoiceFor(session, awaitedVoice);
    if (!ready || session.cancelled) return;
    markLive('voiceReady');
    session.module = await warmReverbFor(ready.files);
    markLive('warm');
    if (!(await activateAudio(session))) return;
    markLive('audioActive');

    let segment = await nextSegmentOf(session, live);
    markLive(`segment:${segment?.length ?? -1}`);
    if (segment === null || session.cancelled) return;
    if (isCurrent(session)) set({ voice: session.plan.voice });
    if (session.plan.voice !== awaitedVoice) {
      ready = await readyVoiceFor(session, session.plan.voice);
      if (!ready || session.cancelled) return;
      session.module = await warmReverbFor(ready.files);
      if (session.cancelled) return;
    }
    session.quality =
      liveVoice().quality ??
      liveQualityFor(
        session.qualityChoice,
        effectiveReadAloudQuality(
          Platform.OS,
          session.qualityChoice,
          useSettingsStore.getState().readAloudSpeedByConfig
        ),
        knownLiveFactor()
      );
    session.configKey = readAloudConfigKey(Platform.OS, session.quality);
    const { language } = session.plan;
    const liveFactors: number[] = [];
    const brokenSegments: {
      text: string;
      seed: number;
      maxChunkDuration: number;
    }[] = [];
    let isOpeningSegment = true;
    while (segment !== null && !session.cancelled) {
      let requestedAt = performance.now();
      const maxChunkDuration =
        (isOpeningSegment && liveModeIsOn()
          ? liveVoice().openingChunkSeconds
          : null) ?? REVERB_MAX_CHUNK_SECONDS;
      isOpeningSegment = false;
      const seed = Math.floor(Math.random() * SEED_RANGE);
      markLive(`text:${seed}:${maxChunkDuration}:${segment}`);
      for await (const chunk of session.module.synthesize(segment, {
        voice: ready.speaker,
        language,
        speed: session.speed,
        sampling: { steps: READ_ALOUD_QUALITY_STEPS[session.quality], seed },
        maxChunkDuration,
      })) {
        if (session.cancelled) break;
        const computeSeconds =
          (performance.now() - requestedAt) / MS_PER_SECOND;
        session.chunks.push(Float32Array.from(chunk.audio));
        session.sampleRate = chunk.sampleRate;
        session.seconds += chunk.duration;
        if (!(await startPlayback(session))) return;
        const sound = chunkSoundShape(chunk.audio);
        markLive(
          `chunk:${chunk.duration.toFixed(2)}:${computeSeconds.toFixed(2)}:${sound.shape}`
        );
          markLive(`diag:${String((globalThis as { __reverbChunkDiag?: string }).__reverbChunkDiag)}`);
        if (sound.broken) saveLiveTestSound(`flag-${seed}-${chunk.chunkIndex}`, chunk.audio);
        if (sound.broken && !brokenSegments.some((b) => b.text === segment)) {
          brokenSegments.push({ text: segment, seed, maxChunkDuration });
        }
        if (chunk.duration > 0 && !live.answerComplete) {
          liveFactors.push(computeSeconds / chunk.duration);
        }
        if (isCurrent(session) && get().phase === 'preparing') {
          set({ phase: 'speaking', synthesisProgress: 1 });
        }
        requestedAt = performance.now();
      }
      segment = await nextSegmentOf(session, live);
      markLive(`segment:${segment?.length ?? -1}`);
    }
    if (liveVoice().probeBrokenSegments && !session.cancelled) {
      for (const broken of brokenSegments) {
        for (let attempt = 0; attempt < BROKEN_SEGMENT_RETRIES; attempt++) {
          const sameSeed = attempt < SAME_SEED_RETRIES;
          const shapes: string[] = [];
          for await (const chunk of session.module.synthesize(broken.text, {
            voice: ready.speaker,
            language,
            speed: session.speed,
            sampling: {
              steps: READ_ALOUD_QUALITY_STEPS[session.quality],
              seed: sameSeed
                ? broken.seed
                : Math.floor(Math.random() * SEED_RANGE),
            },
            maxChunkDuration: broken.maxChunkDuration,
          })) {
            const sound = chunkSoundShape(chunk.audio);
            if (sameSeed && shapes.length < 8) saveLiveTestSound(`again-${broken.seed}-${chunk.chunkIndex}`, chunk.audio);
            shapes.push(`${sound.broken ? 'BROKEN' : 'ok'}/${sound.shape}`);
          }
          markLive(`again:${sameSeed ? 'same' : 'new'}:${shapes.join('|')}`);
        }
      }
    }
    const liveFactor = representativeFactor(liveFactors);
    lastLiveFactor = liveFactor ?? lastLiveFactor;
    const measuredEnough = liveFactors.length >= MIN_CHUNKS_TO_RECORD_SPEED;
    if (
      liveFactor !== null &&
      measuredEnough &&
      !session.overlappedUtilityGeneration
    ) {
      useSettingsStore
        .getState()
        .recordReadAloudSpeed(liveSpeedConfigKey(Platform.OS), liveFactor);
    }
    session.synthesisDone = true;
    releaseSpeechSynthesisGate();
    if (session.cancelled) return;
    session.complete = true;
    set({ totalSeconds: session.seconds });
    feed(session);
    await session.player?.finish();
    session.playedToEnd = !session.cancelled && session.chunks.length > 0;
  };

  const speak = async (session: Session) => {
    if (session.live) {
      holdSpeechSynthesisGate();
      try {
        return await speakLive(session, session.live);
      } finally {
        releaseSpeechSynthesisGate();
      }
    }
    await refuseOnUnsupportedCpu();
    const files = await fetchModelFiles(session);
    if (!files || session.cancelled) return;
    const speaker = await speakerFor(session.plan.voice);
    if (session.cancelled) return;
    await synthesizeSpeech(session, files, speaker);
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
      const answerStillStreaming = session.live && !session.live.answerComplete;
      if (!answerStillStreaming && readAloudBlockedByModel(state)) interrupt();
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
      (!session.live && readAloudBlockedByModel(useLLMStore.getState()))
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
      if (!useSettingsStore.getState().readAloudAuto && !liveModeIsOn()) {
        markLive('release:sessionEnd');
        releaseWarmReverb();
      }
      const ownsSession =
        useSTTStore.getState().audioSessionOwner === session.audioClaim;
      if (session.audioActive && ownsSession && !liveModeIsOn()) {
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
    replayOf: ReadAloudRecording | null,
    live: LiveFeed | null = null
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
      live,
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
    if (
      readAloudBlockedByModel(useLLMStore.getState()) ||
      get().creatingVoice
    ) {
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
      if (session.live && !session.complete) return 0;
      session.shownFraction = playbackFractionOf({
        elapsed: session.player.elapsedSeconds(),
        estimatedSeconds: session.estimatedSeconds,
        producedSeconds: session.seconds,
        complete: session.complete,
        previous: session.shownFraction,
      });
      return session.shownFraction;
    },

    getElapsedSeconds: () => current?.player?.elapsedSeconds() ?? 0,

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

    prewarmLive: async () => {
      const voice = chosenVoiceKey(
        LIVE_OPENING_LANGUAGE,
        useSettingsStore.getState().readAloudVoices
      );
      if (readyVoice?.voice === voice) return;
      if (ongoingDownloadOf(voice) !== null) return;
      if (!(await isReadAloudDownloaded(voice))) return;
      const files = await localReadAloudModel(voice, ignoreProgress);
      const speaker = await speakerFor(voice);
      readyVoice = { voice, files, speaker };
      await warmReverbFor(files);
    },

    releaseLive: () => {
      if (current) return;
      markLive('release:hook');
      releaseWarmReverb();
    },

    beginLive: async (stillWanted) => {
      markLive('beginLive');
      liveStoppedBeforeAnswerEnded = false;
      if (useSTTStore.getState().isDictating) return false;
      const voiceIsReady = readyVoice !== null;
      if (!voiceIsReady && !(await isReadAloudModelDownloaded())) return false;
      if (!stillWanted()) return false;
      if (current) cancel(current);
      const live: LiveFeed = {
        content: '',
        answerComplete: false,
        spokenCharacters: 0,
        spokenText: '',
        wake: null,
        opener:
          liveVoice().opener ??
          openerForSpeed(
            knownLiveFactor() ??
              useSettingsStore.getState().readAloudSpeedByConfig[
                readAloudConfigKey(Platform.OS, 'balanced')
              ] ??
              null
          ),
      };
      const { readAloudVoices } = useSettingsStore.getState();
      const awaitedPlan: ReadAloudPlan = {
        text: '',
        language: LIVE_OPENING_LANGUAGE,
        voice: chosenVoiceKey(LIVE_OPENING_LANGUAGE, readAloudVoices),
      };
      begin(READ_ALOUD_LIVE_SLOT, awaitedPlan, null, live);
      return true;
    },

    feedLive: (content) => {
      const live = current?.live;
      if (!live || live.answerComplete) return;
      live.content = content;
      live.wake?.();
    },

    closeLive: (answer) => {
      const session = current;
      const live = session?.live;
      if (!session || !live || live.answerComplete) {
        const stoppedEarlier = liveStoppedBeforeAnswerEnded;
        liveStoppedBeforeAnswerEnded = false;
        return stoppedEarlier;
      }
      if (!answer) {
        cancel(session);
        liveStoppedBeforeAnswerEnded = false;
        return true;
      }
      live.content = answer.content;
      live.answerComplete = true;
      session.messageId = answer.id;
      set({ messageId: answer.id });
      live.wake?.();
      return true;
    },

    readWrittenAnswer: async (answer) => {
      if (!(await get().beginLive(() => true))) return;
      get().closeLive(answer);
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
