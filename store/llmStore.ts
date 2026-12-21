import {
  type ConversationMemory,
  estimatePromptTokens,
  getAnswerTokenLimit,
  getConversationWindowTokens,
} from '../constants/context-window';
import {
  chosenConversationMemory,
  conversationWindowFor,
} from '../utils/conversationWindow';
import {
  createThinkingOffFilter,
  cutThinkingOffAnswer,
  mapOutsideThink,
  stripThinkBlocks,
  unclosedThinkAsAnswer,
  unclosedThinkText,
  withTemplateThinkOpener,
} from '../utils/thinking';
import { create } from 'zustand';
import { LLMEngine } from '../utils/llmEngine';
import { preferDownloadedCopy } from '../utils/downloadedCopy';
import { Model } from '../database/modelRepository';
import { SQLiteDatabase } from 'expo-sqlite';
import {
  ChatSettings,
  getChatDigest,
  getChatMessages,
  markMessageCutShort,
  markMessageStopped,
  MEMORY_CUT_SHORT,
  Message,
  persistMessage,
  type ConversationMemoryStats,
  RetrievalStats,
  setChatDigest,
  SourceDocument,
} from '../database/chatRepository';
import {
  BENCHMARK_GENERATION_CONFIG,
  BENCHMARK_PROMPT,
  BENCHMARK_TOKEN_TARGET,
} from '../constants/default-benchmark';
import { BenchmarkResultPerformanceNumbers } from '../database/benchmarkRepository';
import type { LLMMessage as ExecutorchMessage } from '../types/llmMessage';
import {
  calculatePerformanceMetrics,
  timeToFirstTokenSince,
} from '../utils/performanceMetrics';
import NetInfo from '@react-native-community/netinfo';
import Toast from 'react-native-toast-message';
import { needsUpdate, requiresUpdate } from '../utils/modelUpdate';
import { onModelFilesReplaced } from '../utils/modelFilesReplaced';
import { Feedback } from '../utils/Feedback';
import {
  answerLanguageAnchor,
  browsingAnswerNote,
  answerLanguageOf,
  focusedRetrySystemPrompt,
  finalAnswerSystemPrompt,
  finalAnswerPrompt,
  prepareMessagesForLLM,
} from '../utils/promptUtils';
import { type QuestionLanguage } from '../utils/questionLanguage';
import {
  detectGroundingCaveats,
  claimsMissingEvidenceItHas,
  answerUsesNoRetrievedEvidence,
  answerStatesFigure,
  buriesFigureContextOffers,
  evidenceLinesFor,
  aspectsMissingFromAnswer,
  humanizeSourceReferences,
  isCircularNonAnswer,
  isDanglingListAnswer,
  endsInsideList,
  joinContinuation,
  isQuestionEchoAnswer,
  isAnswerInOtherLanguage,
  slipsIntoEastAsianScript,
  strayedFromWelcome,
  retryDropsGroundedDetail,
  stripEchoedQuestionPrefix,
  stripSourceLabels,
  pickCitationsByAnswer,
  restrictCitationsToContext,
  sourcesBlockOf,
} from '../utils/messageSources';
import { sourcesPresentInContext } from '../utils/contextUtils';
import { normalizeModelText } from '../utils/normalizeModelText';
import { stripSpecialTokens } from '../utils/specialTokens';
import {
  endsInRunawayRepeat,
  isRepetitionFromTheStart,
  truncateAtRepeatedClause,
} from '../utils/loopDetection';
import { recordAnswerTrace, type AnswerRetry } from '../utils/answerTrace';
import { answerAfterNarration } from '../utils/web/agent/answerAfterNarration';
import { draftTail, showsItsWorking } from '../utils/web/agent/workingShown';
import { citePricesBySource } from '../utils/web/agent/agentSources';
import {
  calculatorResultLeftOut,
  calculatorResultRetryPrompt,
} from '../utils/web/agent/calculatorResult';
import {
  pricesMissingFromEvidence,
  reducedPricesGivenAsFull,
  withoutUnbackedPrices,
} from '../utils/web/agent/answerFigures';
import {
  digestReplyIsComplete,
  updateConversationDigest,
} from '../utils/conversationDigest';
import type { WebIntentKind } from '../utils/web/intentKind';
import { useSettingsStore } from './settingsStore';
import { openingWelcomeFor } from '../utils/openingGreeting';
import {
  getMemoryFootprintBytes,
  isMemoryMetricAvailable,
  memorySampleIntervalMs,
  releaseMlxCache,
} from '../modules/memory-probe';
import { useWebSearchStore } from './webSearchStore';
import {
  getGenerationConfigForModel,
  runsOnMlxDelegate,
} from '../constants/default-models';
import {
  chatTemplateFlagsFor,
  usesTemplateThinkingSwitch,
} from '../constants/model-profiles';
import { promptReviewAfterAnswer } from '../utils/reviewPrompt';
import { countFinishedAnswer } from '../utils/answerUsage';
import { countWords } from '../utils/usageStats';
import { cpuLacksLseAtomics } from '../utils/cpuSupport';
import { useModelStore } from './modelStore';
import {
  noteModelLoadSettled,
  noteModelLoadStarting,
} from '../utils/modelFileIntegrity';
import { UNSUPPORTED_CPU_REFUSAL } from '../constants/cpu-support';
import { rememberModelContextCapacity } from '../utils/modelContextCapacity';
import {
  toolSchemasOf,
  type ChatToolSet,
  type ToolSchema,
} from '../utils/tools/chatTools';
import {
  createToolCallGate,
  type ToolCallGate,
} from '../utils/tools/toolCallFormat';
import { runToolLoop, type ToolUse } from '../utils/tools/runToolLoop';
import {
  MAX_TOOL_ROUNDS,
  WEB_AGENT_CHECK_IN_MS,
  WEB_AGENT_CHECK_IN_REPLY_MS,
  WEB_AGENT_SIGN_IN_REPLY_MS,
} from '../constants/tool-calling';
import {
  openSignInBrowser,
  setSignInPrompter,
  waitForBrowserClose,
} from '../utils/web/agent/signInPrompt';
import { hostname } from '../utils/web/hostname';
import {
  SIGN_IN_CARD_CONFIRM,
  SIGN_IN_CARD_DETAIL,
  SIGN_IN_CARD_SKIP,
  signInCardTitle,
} from '../constants/copy/websites';
import { useToolConfirmationStore } from './toolConfirmationStore';

export interface LLMStore {
  isLoading: boolean;
  isGenerating: boolean;
  isProcessingPrompt: boolean;
  isRefining: boolean;
  isBenchmarking: boolean;
  isUtilityGenerating: boolean;
  db: SQLiteDatabase | null;
  model: Model | null;
  performance: {
    tokenCount: number;
    firstTokenTime: number;
  };
  activeChatId: number | null;
  generatingForChatId: number | null;
  generatingMessageLocalId: number | null;
  activeChatMessages: Message[];
  activeChatDigest: string | null;
  activeChatDigestChatId: number | null;
  generationError: { chatId: number; message: string } | null;
  retryArmedForChatId: number | null;
  memoryStalls: Record<number, number>;

  setDB: (db: SQLiteDatabase) => void;
  loadModel: (model: Model, hardReload?: boolean) => Promise<void>;
  runWithModelOffloaded: <T>(
    operation: () => Promise<T>,
    options?: { restore?: boolean }
  ) => Promise<T>;
  setActiveChatId: (chatId: number | null) => Promise<void>;
  sendChatMessage: (
    newMessage: string,
    chatId: number,
    buildSources: (
      signal?: AbortSignal,
      readyModel?: Model | null
    ) => Promise<{
      context: string[];
      sourceDocuments?: SourceDocument[];
      preferredSourceDocuments?: SourceDocument[];
      webIntent?: string;
      webIntentKind?: WebIntentKind;
      webSubQueries?: string[];
      webWeak?: boolean;
      webSearchFailed?: boolean;
      retrievalStats?: RetrievalStats;
      recallSimilarities?: Map<number, number> | null;
      answersFromDocument?: boolean;
      ceilingTokens?: number;
      conversationMemory?: ConversationMemory;
      toolSet?: ChatToolSet;
    }>,
    settings: ChatSettings,
    imagePath?: string,
    documentName?: string,
    isRetry?: boolean
  ) => Promise<boolean>;
  retryLastGeneration: () => Promise<void>;
  appLeftForeground: () => void;
  appWentToBackground: () => void;
  appReturnedToForeground: () => void;
  runBenchmark: () => Promise<BenchmarkResultPerformanceNumbers | undefined>;
  generateUtility: (
    messages: ExecutorchMessage[],
    options?: UtilityOptions
  ) => Promise<string>;
  interrupt: () => void;
  sendEventMessage: (chatId: number, message: string) => Promise<void>;
  refreshActiveChatMessages: () => Promise<void>;
}

let llmInstance: LLMEngine | null = null;
let instanceRunsOnMlx = false;
let modelOffloadChain: Promise<void> = Promise.resolve();
let modelLoadChain: Promise<void> = Promise.resolve();
let nextTurnHeldUntil: Promise<unknown> = Promise.resolve();

export const holdNextTurnUntil = (released: Promise<unknown>): void => {
  nextTurnHeldUntil = released.catch(() => undefined);
};
let runnerChain: Promise<unknown> = Promise.resolve();
let runnerEpoch = 0;

const cancelQueuedRunnerWork = () => {
  runnerEpoch += 1;
};

const withExclusiveRunner = <T>(
  operation: (isCancelled: () => boolean) => Promise<T>
): Promise<T> => {
  const enqueuedEpoch = runnerEpoch;
  const run = () => operation(() => runnerEpoch !== enqueuedEpoch);
  const result = runnerChain.then(run, run);
  runnerChain = result.then(
    () => undefined,
    () => undefined
  );
  return result;
};

type LLMGenerationConfig = ReturnType<typeof getGenerationConfigForModel>;

let appliedGenerationConfig: string | null = null;

const applyGenerationConfig = (
  instance: LLMEngine,
  generationConfig: LLMGenerationConfig | undefined
) => {
  if (!generationConfig) return;
  const requested = JSON.stringify(generationConfig);
  if (requested === appliedGenerationConfig) return;
  instance.configure({ generationConfig });
  appliedGenerationConfig = requested;
};

type FailedGenerationRequest = {
  newMessage: string;
  chatId: number;
  buildSources: Parameters<LLMStore['sendChatMessage']>[2];
  settings: ChatSettings;
  imagePath?: string;
  documentName?: string;
  reusePersistedUser: boolean;
};

let failedGenerationRequest: FailedGenerationRequest | null = null;
let instanceBehindFailedTurn: LLMEngine | null = null;

let appIsAway = false;
let appIsInBackground = false;
let backgroundReleaseTimer: ReturnType<typeof setTimeout> | null = null;
let appWasAwayDuringTurn = false;
let turnHeldUntilForeground: FailedGenerationRequest | null = null;

const withoutAbandonedAnswer = (
  messages: Message[],
  chatId: number
): Message[] =>
  messages.filter(
    (message) =>
      !(
        message.id === -1 &&
        message.role === 'assistant' &&
        message.chatId === chatId
      )
  );

const armRetry = (
  set: (partial: Partial<LLMStore>) => void,
  request: FailedGenerationRequest | null
) => {
  failedGenerationRequest = request;
  instanceBehindFailedTurn = request ? llmInstance : null;
  set({ retryArmedForChatId: request?.chatId ?? null });
};

let streamBuffer = '';
let streamTokenCount = 0;
let streamFirstTokenTime = 0;
let streamStopRequested = false;
let streamFlushScheduled = false;
let streamedSoFar = '';
const RUNAWAY_CHECK_EVERY_TOKENS = 16;
let thinkOpenedByTemplate = false;
let thinkClosedByTemplate = false;
let generationSawToken = false;
let thinkingOffFilter = createThinkingOffFilter();
let flushStreamNow = () => {};
let toolCallGate: ToolCallGate | null = null;
let toolTurnVisibleAt = 0;

const gatedText = (text: string): string => {
  if (!toolCallGate) return text;
  const visible = toolCallGate.push(text);
  if (visible && toolTurnVisibleAt === 0) toolTurnVisibleAt = performance.now();
  return visible;
};

const gateTail = (): string => {
  if (!toolCallGate) return '';
  const tail = toolCallGate.finish();
  if (tail && toolTurnVisibleAt === 0) toolTurnVisibleAt = performance.now();
  return tail;
};

const resetStreamState = () => {
  streamBuffer = '';
  streamTokenCount = 0;
  streamFirstTokenTime = 0;
  streamStopRequested = false;
  streamFlushScheduled = false;
  streamedSoFar = '';
};

const streamedTextOf = (token: string): string => {
  if (!thinkClosedByTemplate || benchmarkTokenBudget !== null) return token;
  const endedBefore = thinkingOffFilter.answerEnded();
  const text = thinkingOffFilter.push(token);
  if (!endedBefore && thinkingOffFilter.answerEnded() && llmInstance) {
    interruptQuietly(llmInstance);
  }
  return text;
};

let benchmarkTokenBudget: number | null = null;
let suppressUtilityStreaming = false;
let utilityChain: Promise<void> = Promise.resolve();

export interface UtilityOptions {
  background?: boolean;
  isComplete?: (text: string) => boolean;
}

interface UtilityRun extends UtilityOptions {
  text: string;
  completed: boolean;
  abandoned: boolean;
  interruptSent: boolean;
  settled: boolean;
}

const startUtilityRun = (options: UtilityOptions = {}): UtilityRun => ({
  ...options,
  text: '',
  completed: false,
  abandoned: false,
  interruptSent: false,
  settled: false,
});

let latestUtilityRun: UtilityRun | null = null;
let streamingUtilityRun: UtilityRun | null = null;

const utilityRunShouldStop = (run: UtilityRun, token: string): boolean => {
  if (!run.completed && !run.abandoned) {
    run.text += token;
    run.completed = !!run.isComplete?.(run.text);
  }
  if (!(run.completed || run.abandoned) || run.interruptSent) return false;
  run.interruptSent = true;
  return true;
};

const utilityRunResult = (run: UtilityRun, result: unknown): string => {
  if (run.abandoned) return '';
  if (run.completed) return run.text;
  return typeof result === 'string' ? result : '';
};
let warmingUp: LLMEngine | null = null;
let warmupStopRequested = false;
let modelWarmup: Promise<void> = Promise.resolve();
let sendAbortController: AbortController | null = null;
let messageLocalIdSeq = 0;
const nextMessageLocalId = () => (messageLocalIdSeq += 1);

const buildAssistantPlaceholder = (
  chatId: number,
  model: Model | null
): Message => ({
  role: 'assistant',
  content: '',
  modelName: model?.modelName,
  chatId,
  timestamp: Date.now(),
  id: -1,
  localId: nextMessageLocalId(),
});

const withNoThink = (messages: ExecutorchMessage[]): ExecutorchMessage[] => {
  if (messages.length === 0) return messages;
  const last = messages.length - 1;
  return messages.map((message, index) =>
    index === last
      ? { ...message, content: `${message.content} /no_think` }
      : message
  );
};

const createMemoryTracker = (onUpdate: (footprintBytes: number) => void) => {
  if (!isMemoryMetricAvailable()) {
    return { start: () => {}, stop: () => {} };
  }

  let trackerId: ReturnType<typeof setInterval> | undefined;

  const sample = () => {
    const footprint = getMemoryFootprintBytes();
    if (footprint !== null) onUpdate(footprint);
  };

  return {
    start: () => {
      sample();
      trackerId = setInterval(sample, memorySampleIntervalMs());
    },
    stop: () => {
      if (trackerId === undefined) return;
      clearInterval(trackerId);
      trackerId = undefined;
      sample();
    },
  };
};

const withoutMemoryStall = (
  memoryStalls: Record<number, number>,
  chatId: number
): Record<number, number> => {
  const { [chatId]: _retired, ...rest } = memoryStalls;
  return rest;
};

const waitForModelLoad = async (get: () => LLMStore): Promise<void> => {
  while (get().isLoading) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

const waitForSettingsHydration = async (): Promise<void> => {
  if (useSettingsStore.getState().hasHydrated) return;
  await new Promise<void>((resolve) => {
    const unsubscribe = useSettingsStore.subscribe((state) => {
      if (state.hasHydrated) {
        unsubscribe();
        resolve();
      }
    });
  });
};

const MODEL_IDLE_WAIT_LIMIT_MS = 60_000;

const modelIsBusy = (get: () => LLMStore) =>
  get().isLoading || get().isGenerating || get().isUtilityGenerating;

const waitForModelToBecomeIdle = async (get: () => LLMStore) => {
  while (modelIsBusy(get)) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

const waitForModelToBecomeIdleWithin = async (
  get: () => LLMStore,
  limitMs: number
): Promise<boolean> => {
  const deadline = Date.now() + limitMs;
  while (modelIsBusy(get)) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
};

type StoreSet = (
  partial: Partial<LLMStore> | ((state: LLMStore) => Partial<LLMStore>)
) => void;

let instanceFiles: Model | null = null;

const sameFiles = (model: Model, loaded: Model | null) =>
  !!loaded &&
  model.modelPath === loaded.modelPath &&
  model.tokenizerPath === loaded.tokenizerPath &&
  model.tokenizerConfigPath === loaded.tokenizerConfigPath;

const unloadLLM = () => {
  appliedGenerationConfig = null;
  if (!llmInstance) return false;
  llmInstance.delete();
  llmInstance = null;
  instanceFiles = null;
  if (instanceRunsOnMlx) releaseMlxCache();
  instanceRunsOnMlx = false;
  return true;
};

const interruptQuietly = (instance: LLMEngine) => {
  try {
    instance.interrupt();
  } catch (error) {
    console.warn('Interrupt before unload failed', error);
  }
};

const unloadLLMWhenIdle = (): Promise<void> => {
  const target = llmInstance;
  if (!target) return Promise.resolve();
  interruptQuietly(target);
  return withExclusiveRunner(async () => {
    if (llmInstance === target) unloadLLM();
  });
};

export const BACKGROUND_RELEASE_DELAY_MS = 5_000;

const cancelBackgroundRelease = () => {
  if (backgroundReleaseTimer === null) return;
  clearTimeout(backgroundReleaseTimer);
  backgroundReleaseTimer = null;
};

const modelIsInUse = (get: () => LLMStore) =>
  get().isLoading ||
  get().isGenerating ||
  get().isProcessingPrompt ||
  get().isBenchmarking ||
  get().isUtilityGenerating;

export const MODEL_WARMUP_TIMEOUT_MS = 3_000;

const WARMUP_MESSAGES: ExecutorchMessage[] = [
  { role: 'system', content: 'Reply in one word.' },
  { role: 'user', content: 'hi' },
];

const warmUpModel = (instance: LLMEngine): Promise<void> => {
  if (appIsInBackground) return Promise.resolve();
  const generation = withExclusiveRunner(async (isCancelled) => {
    if (llmInstance !== instance || isCancelled()) return;
    warmingUp = instance;
    warmupStopRequested = false;
    try {
      await instance.generate(WARMUP_MESSAGES);
    } catch (error) {
      console.warn('Model warm-up failed', error);
    } finally {
      warmingUp = null;
    }
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeLimit = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      if (warmingUp === instance) interruptQuietly(instance);
      resolve();
    }, MODEL_WARMUP_TIMEOUT_MS);
  });
  const warmup = Promise.race([generation, timeLimit]).finally(() =>
    clearTimeout(timer)
  );
  modelWarmup = warmup;
  return warmup;
};

const releaseModelOnceIdleInBackground = (get: () => LLMStore) => {
  cancelBackgroundRelease();
  backgroundReleaseTimer = setTimeout(() => {
    backgroundReleaseTimer = null;
    if (!appIsInBackground) return;
    if (modelIsInUse(get)) {
      releaseModelOnceIdleInBackground(get);
      return;
    }
    void unloadLLMWhenIdle();
  }, BACKGROUND_RELEASE_DELAY_MS);
};

export const modelLoadFailedCopy = (modelName: string) =>
  `${modelName} could not be loaded. Try again or pick another model.`;

export const modelNeedsUpdateCopy = (modelName: string) =>
  `${modelName} needs a one-time update. Connect to the internet and tap Update.`;

const rememberContextCapacityOf = (model: Model, engine: LLMEngine) => {
  try {
    rememberModelContextCapacity(model.id, engine.getMaxContextLength());
  } catch (error) {
    console.warn('Could not read the model context capacity', error);
  }
};

const loadModelInstance = async (
  model: Model,
  hardReload: boolean,
  set: StoreSet,
  get: () => LLMStore
) => {
  const { model: currentModel } = get();
  if (
    model.id === currentModel?.id &&
    sameFiles(model, instanceFiles) &&
    llmInstance &&
    !hardReload
  ) {
    return;
  }
  await unloadLLMWhenIdle();

  resetStreamState();
  set({ isLoading: true, model });

  if (!(await useModelStore.getState().verifyModelFile(model))) {
    set({ isLoading: false, model: null });
    return;
  }

  const flushStream = () => {
    streamFlushScheduled = false;
    if (benchmarkTokenBudget !== null) {
      streamBuffer = '';
      return;
    }
    if (!streamBuffer) return;
    const chunk = streamBuffer;
    streamBuffer = '';
    const text =
      !streamedSoFar && thinkOpenedByTemplate
        ? withTemplateThinkOpener(chunk)
        : chunk;
    streamedSoFar += text;
    const snapshot = get();
    const turnLocalId = snapshot.generatingMessageLocalId;
    const shouldAppendToActiveChat =
      snapshot.generatingForChatId === snapshot.activeChatId &&
      turnLocalId !== null &&
      snapshot.activeChatMessages.some((msg) => msg.localId === turnLocalId);
    set((state) => ({
      isProcessingPrompt: false,
      performance: {
        tokenCount: streamTokenCount,
        firstTokenTime: streamFirstTokenTime,
      },
      activeChatMessages: shouldAppendToActiveChat
        ? state.activeChatMessages.map((msg) =>
            msg.localId === turnLocalId
              ? { ...msg, content: msg.content + text }
              : msg
          )
        : state.activeChatMessages,
    }));
  };

  flushStreamNow = flushStream;

  const fromDisk = (path: string) =>
    model.isDownloaded ? preferDownloadedCopy(path) : path;

  const downloadedWeights = model.isDownloaded && model.source !== 'local';

  try {
    instanceRunsOnMlx = runsOnMlxDelegate(model);
    instanceFiles = model;
    if (downloadedWeights) await noteModelLoadStarting(model.modelPath);
    llmInstance = await LLMEngine.load(
      {
        modelSource: fromDisk(model.modelPath),
        tokenizerSource: fromDisk(model.tokenizerPath),
        tokenizerConfigSource: fromDisk(model.tokenizerConfigPath),
        vision: model.vision,
      },
      (token) => {
        if (warmingUp) {
          if (!warmupStopRequested) {
            warmupStopRequested = true;
            interruptQuietly(warmingUp);
          }
          return;
        }
        generationSawToken = true;
        if (streamingUtilityRun) {
          if (utilityRunShouldStop(streamingUtilityRun, token) && llmInstance) {
            interruptQuietly(llmInstance);
          }
          return;
        }
        if (suppressUtilityStreaming) return;
        if (streamStopRequested) return;

        const isFirstToken = streamTokenCount === 0;

        if (isFirstToken && !get().isBenchmarking) {
          Feedback.firstToken();
        }

        /* Temporary solution to handle interrupt during prefill, needs to be fixed in the
        react-native-executorch library
        */
        if (isFirstToken) {
          const snapshot = get();
          if (!snapshot.isProcessingPrompt && !snapshot.isGenerating) {
            streamStopRequested = true;
            llmInstance?.interrupt();
            return;
          }
          streamFirstTokenTime = performance.now();
        }

        streamTokenCount += 1;
        if (
          benchmarkTokenBudget !== null &&
          (llmInstance?.getGeneratedTokenCount() ?? 0) >= benchmarkTokenBudget
        ) {
          llmInstance?.interrupt();
        }
        streamBuffer += gatedText(streamedTextOf(token));
        if (
          streamTokenCount % RUNAWAY_CHECK_EVERY_TOKENS === 0 &&
          llmInstance &&
          endsInRunawayRepeat(streamedSoFar + streamBuffer)
        ) {
          interruptQuietly(llmInstance);
        }
        if (!streamFlushScheduled) {
          streamFlushScheduled = true;
          requestAnimationFrame(flushStream);
        }
      }
    );
    await noteModelLoadSettled();

    applyGenerationConfig(llmInstance, getGenerationConfigForModel(model));
    rememberContextCapacityOf(model, llmInstance);
    await warmUpModel(llmInstance);

    set({ isLoading: false });
  } catch (e) {
    console.error('Error loading model:', e);
    unloadLLM();
    set({ isLoading: false, model: null });
    if (!downloadedWeights) await noteModelLoadSettled();
    const fileStillUsable =
      !downloadedWeights ||
      (await useModelStore.getState().verifyModelFile(model));
    if (!fileStillUsable) return;
    Toast.show({
      type: 'defaultToast',
      text1: needsUpdate(model)
        ? modelNeedsUpdateCopy(model.modelName)
        : modelLoadFailedCopy(model.modelName),
    });
  }
};

const STOPPED_BY_USER = 'Stopped by the user';

const endsWhenStopped = <T>(work: Promise<T>, stop: AbortSignal): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const giveUp = () => reject(new Error(STOPPED_BY_USER));
    work
      .then(resolve, reject)
      .finally(() => stop.removeEventListener('abort', giveUp));
    if (stop.aborted) {
      giveUp();
      return;
    }
    stop.addEventListener('abort', giveUp, { once: true });
  });

const updateChatStateForGeneration = (
  set: (
    partial: Partial<LLMStore> | ((state: LLMStore) => Partial<LLMStore>)
  ) => void,
  phase: 'start' | 'generating' | 'complete' | 'failed',
  data?: {
    chatId?: number;
    activeChatMessages?: Message[];
    userMessage?: Message;
    assistantPlaceholder?: Message;
    assistantMessage?: Message;
    timeToFirstToken?: number;
    tokensPerSecond?: number;
    localId?: number;
  }
) => {
  switch (phase) {
    case 'start':
      set({
        isProcessingPrompt: true,
        generatingForChatId: data?.chatId,
        generatingMessageLocalId: data?.localId ?? null,
        ...(data?.chatId !== undefined ? { activeChatId: data.chatId } : {}),
        activeChatMessages: data?.activeChatMessages,
      });
      break;
    case 'generating':
      resetStreamState();
      set({
        isGenerating: true,
        performance: {
          tokenCount: 0,
          firstTokenTime: 0,
        },
      });
      break;
    case 'complete':
      streamBuffer = '';
      streamedSoFar = '';
      if (
        data?.timeToFirstToken !== undefined &&
        data?.tokensPerSecond !== undefined
      ) {
        set((state) => ({
          activeChatMessages: state.activeChatMessages.map((msg) =>
            msg.localId === (data.localId ?? state.generatingMessageLocalId) &&
            msg.role === 'assistant'
              ? {
                  ...msg,
                  id: data.assistantMessage?.id ?? msg.id,
                  content: data.assistantMessage?.content ?? msg.content,
                  sourceDocuments:
                    data.assistantMessage?.sourceDocuments ??
                    msg.sourceDocuments,
                  groundingCaveats:
                    data.assistantMessage?.groundingCaveats ??
                    msg.groundingCaveats,
                  stoppedByUser:
                    data.assistantMessage?.stoppedByUser ?? msg.stoppedByUser,
                  cutShortReason:
                    data.assistantMessage?.cutShortReason ?? msg.cutShortReason,
                  timeToFirstToken: data.timeToFirstToken!,
                  tokensPerSecond: data.tokensPerSecond!,
                }
              : msg
          ),
          isGenerating: false,
          isRefining: false,
          generatingForChatId: null,
          generatingMessageLocalId: null,
          isProcessingPrompt: false,
        }));
      } else {
        set({
          isGenerating: false,
          isRefining: false,
          generatingForChatId: null,
          generatingMessageLocalId: null,
          isProcessingPrompt: false,
        });
      }
      break;
    case 'failed':
      streamBuffer = '';
      streamedSoFar = '';
      // Drop the empty assistant placeholder left behind when generation
      // failed, was interrupted before any tokens, or produced no response.
      set((state) => {
        const messages = state.activeChatMessages;
        const turnLocalId = data?.localId ?? state.generatingMessageLocalId;
        const cleaned = messages.filter(
          (message) =>
            !(
              message.localId === turnLocalId &&
              message.role === 'assistant' &&
              message.id === -1 &&
              !stripThinkBlocks(message.content).trim()
            )
        );
        return {
          activeChatMessages: cleaned,
          isGenerating: false,
          isRefining: false,
          generatingForChatId: null,
          generatingMessageLocalId: null,
          isProcessingPrompt: false,
        };
      });
      useWebSearchStore.getState().resetTrace();
      break;
  }
};

const DANGLING_LIST_CONTINUATION_PROMPT =
  'You started a list but stopped right after the introduction, with no items. ' +
  'Continue now with ONLY the actual list items — do not repeat or rephrase the ' +
  'introduction, and do not add any other commentary.';

const CIRCULAR_ANSWER_RETRY_PROMPT =
  'That reply only talked about the sources instead of answering. State the ' +
  'answer itself now, in your own words, and mention a source only where it ' +
  'backs a specific fact.';

const QUESTION_ECHO_RETRY_PROMPT =
  'That reply only repeated the question back instead of answering it. Answer ' +
  'the question now, directly, using the information you were given. Do not ' +
  'restate or rephrase the question.';

const NO_ANSWER_FALLBACK: Record<string, string> = {
  pl: 'Nie udało mi się odpowiedzieć na to pytanie na podstawie znalezionych źródeł.',
  en: 'I could not answer this question from the sources I found.',
};

const noAnswerFallback = (language: QuestionLanguage | null): string =>
  NO_ANSWER_FALLBACK[language?.code ?? 'en'] ?? NO_ANSWER_FALLBACK.en!;

const EVIDENCE_PRESENT_RETRY_PROMPT =
  'The block does contain a figure of the kind the question asks for. Read it ' +
  'again, including the page titles, find that value and answer with it. Only ' +
  'if it truly is not there, say so.';

const SOURCES_COVER_TOPIC_RETRY_PROMPT =
  'The sources do discuss what the question asks about. Answer the ' +
  'question directly in your first sentence with the fact or figure the ' +
  'sources give, exactly as they give it. Do not describe, list or ' +
  'summarize the sources. If they cover it only in part, give that part ' +
  'instead of refusing.';

const quotedEvidenceLines = (lines: string[]): string =>
  lines.map((line) => `"${line}"`).join('\n');

const focusedEvidencePrompt = (question: string, lines: string[]): string =>
  'These lines were quoted from the sources retrieved for the question ' +
  'below. Answer it in one or two sentences, giving the figure they state ' +
  'in the first sentence, exactly as they give it. If the lines do not ' +
  'hold it, say the sources do not state it.\n' +
  `${quotedEvidenceLines(lines)}\n\nQuestion: ${question}`;

const aspectCoverageRetryPrompt = (aspects: string[]): string =>
  'The answer does not address: ' +
  aspects.map((aspect) => `"${aspect}"`).join(', ') +
  '. The sources do cover it. Write the complete answer again: keep what you ' +
  'already said and add what the sources say about that part as well.';

const unbackedPriceRetryPrompt = (prices: string[]): string =>
  'These prices in your answer do not appear on any page or search result ' +
  'you read: ' +
  prices.map((price) => `"${price}"`).join(', ') +
  '. A number next to a product can be a rating, a count or a size. Write ' +
  'the answer again using only prices that the results show with their ' +
  'currency, or say the price was not found.';

const reducedPriceRetryPrompt = (prices: string[]): string =>
  'The page shows ' +
  prices.map((price) => `"${price}"`).join(', ') +
  ' as a reduced price (for students, children, seniors or other concessions), ' +
  'not the normal one. Write the answer again starting with the normal full ' +
  'price the page shows; mention the reduced price only as reduced.';

const WRONG_LANGUAGE_RETRY_PROMPT =
  'That reply was written in the wrong language. Write the same answer again, ' +
  'with the same facts, in the language of the question, and do not switch ' +
  'language or script partway through.';

const carriesAnswer = (response: string): boolean => {
  if (stripThinkBlocks(response).trim()) return true;
  const unclosed = unclosedThinkText(response).trim();
  return Boolean(unclosed) && !isRepetitionFromTheStart(unclosed);
};

const tidyVisibleAnswer = (response: string): string =>
  mapOutsideThink(stripSpecialTokens(response), (segment) =>
    truncateAtRepeatedClause(normalizeModelText(segment))
  );

const runUtilityGeneration = (
  set: StoreSet,
  instance: LLMEngine,
  messages: ExecutorchMessage[],
  model: Model | null,
  run: UtilityRun
): Promise<string> => {
  set({ isUtilityGenerating: true });
  return withExclusiveRunner(async (isCancelled) => {
    if (llmInstance !== instance || isCancelled() || run.abandoned) {
      set({ isUtilityGenerating: false });
      run.settled = true;
      return '';
    }
    suppressUtilityStreaming = true;
    streamingUtilityRun = run;
    try {
      const prepared =
        model?.thinking && !usesTemplateThinkingSwitch(model)
          ? withNoThink(messages)
          : messages;
      if (model) {
        applyGenerationConfig(
          instance,
          getGenerationConfigForModel(model, true)
        );
      }
      instance.setChatTemplateFlags(chatTemplateFlagsFor(model, false));
      const result = await instance.generate(prepared);
      reportPromptEstimateAccuracy(prepared, instance, 'utility');
      return utilityRunResult(run, result);
    } catch (error) {
      if (run.abandoned || run.completed) return utilityRunResult(run, '');
      console.warn('generateUtility failed', error);
      return '';
    } finally {
      if (model) {
        applyGenerationConfig(instance, getGenerationConfigForModel(model));
      }
      streamingUtilityRun = null;
      suppressUtilityStreaming = false;
      set({ isUtilityGenerating: false });
      run.settled = true;
    }
  });
};

const abandonBackgroundUtility = () => {
  const run = latestUtilityRun;
  if (!run?.background || run.settled || run.abandoned) return;
  run.abandoned = true;
  if (streamingUtilityRun === run && llmInstance) {
    interruptQuietly(llmInstance);
  }
};

const GENERATION_FAILED = 'Failed to generate a response.';

const describeGenerationFailure = (): string =>
  'The model returned an empty response';

const NUDGE_TIME_BUDGET_MS = 40_000;
const WRONG_LANGUAGE_TIME_BUDGET_MS = 180_000;
export const FIRST_TOKEN_TIMEOUT_MS = 5 * 60_000;

const digestForChat = (get: () => LLMStore, chatId: number): string | null =>
  get().activeChatDigestChatId === chatId ? get().activeChatDigest : null;

const promptTextOf = (messages: ExecutorchMessage[]): string =>
  messages
    .map((message) =>
      typeof message.content === 'string'
        ? message.content
        : JSON.stringify(message.content)
    )
    .join(' ');

interface TurnWindowChoice {
  memory: ConversationMemory;
  thinkingEnabled?: boolean;
  carriesSources: boolean;
  ceilingTokens?: number;
}

const TOOL_TURN_RESERVE_TOKENS = 1600;

const pagesReadIn = (uses: ToolUse[]): number =>
  uses.filter((use) => use.name === 'open_page' && use.status === 'ok').length;

const askToKeepBrowsing = (
  messageLocalId: number,
  elapsedMs: number,
  uses: ToolUse[],
  signal: AbortSignal
): Promise<boolean> => {
  const pages = pagesReadIn(uses);
  const seconds = Math.round(elapsedMs / 1000);
  const answer = useToolConfirmationStore.getState().ask(
    messageLocalId,
    {
      title: 'Still searching the web',
      detail: `${seconds} s so far, ${pages} ${pages === 1 ? 'page' : 'pages'} read. Keep looking, or answer with what was found?`,
      confirmLabel: 'Keep looking',
      cancelLabel: 'Answer now',
    },
    signal
  );
  const timer = setTimeout(
    () => useToolConfirmationStore.getState().respond(false),
    WEB_AGENT_CHECK_IN_REPLY_MS
  );
  return answer.finally(() => clearTimeout(timer));
};

const askToSignInToSite = async (
  messageLocalId: number,
  url: string,
  signal?: AbortSignal
): Promise<boolean> => {
  const turnSignal = signal ?? new AbortController().signal;
  const timer = setTimeout(
    () => useToolConfirmationStore.getState().respond(false),
    WEB_AGENT_SIGN_IN_REPLY_MS
  );
  const wantsToSignIn = await useToolConfirmationStore
    .getState()
    .ask(
      messageLocalId,
      {
        title: signInCardTitle(hostname(url)),
        detail: SIGN_IN_CARD_DETAIL,
        confirmLabel: SIGN_IN_CARD_CONFIRM,
        cancelLabel: SIGN_IN_CARD_SKIP,
      },
      turnSignal
    )
    .finally(() => clearTimeout(timer));
  if (!wantsToSignIn || turnSignal.aborted) return false;
  if (!openSignInBrowser(url)) return false;
  await waitForBrowserClose(turnSignal);
  return !turnSignal.aborted;
};

const answerTokenLimitFor = (
  model: Model | null,
  messages: ExecutorchMessage[],
  window: TurnWindowChoice
): number | undefined =>
  model
    ? getAnswerTokenLimit(
        model,
        conversationWindowFor(model, window),
        estimatePromptTokens(promptTextOf(messages))
      )
    : undefined;

const reportPromptEstimateAccuracy = (
  messages: ExecutorchMessage[],
  instance: { getPromptTokensCount?: () => number },
  role: 'chat' | 'utility' = 'chat'
): void => {
  if (!__DEV__ || typeof instance.getPromptTokensCount !== 'function') {
    return;
  }
  const actual = instance.getPromptTokensCount();
  if (!actual) return;
  const assembled = promptTextOf(messages);
  const estimated = estimatePromptTokens(assembled);
  console.log(
    '[prompt-tokens]',
    JSON.stringify({
      role,
      estimated,
      actual,
      ratio: +(estimated / actual).toFixed(3),
      chars: assembled.length,
    })
  );
};

type LLMGenerationResult = {
  response: string | null;
  writtenText?: string | null;
  performance: {
    timeToFirstToken: number;
    tokensPerSecond: number;
    tokenCount: number;
  };
  stalled: boolean;
};

const NOTHING_GATHERED: Awaited<
  ReturnType<Parameters<LLMStore['sendChatMessage']>[2]>
> = { context: [] };

const WELCOME_WRITING_MIN_BILLIONS = 0.6;

const cannotWriteWelcome = (model: Model): boolean =>
  typeof model.parameters === 'number' &&
  model.parameters < WELCOME_WRITING_MIN_BILLIONS;

const NO_LLM_RESPONSE: LLMGenerationResult = {
  response: null,
  performance: { timeToFirstToken: 0, tokensPerSecond: 0, tokenCount: 0 },
  stalled: false,
};

interface ToolGeneration {
  tools?: ToolSchema[];
}

const generateLLMResponse = (
  messages: ExecutorchMessage[],
  get: () => LLMStore,
  generationConfig?: LLMGenerationConfig,
  chatTemplateFlags: Record<string, unknown> = {},
  answerTokenLimit?: number,
  toolGeneration?: ToolGeneration
): Promise<LLMGenerationResult> => {
  const instance = llmInstance;
  if (!instance) return Promise.resolve(NO_LLM_RESPONSE);

  return withExclusiveRunner<LLMGenerationResult>(async (isCancelled) => {
    if (llmInstance !== instance || isCancelled()) return NO_LLM_RESPONSE;
    applyGenerationConfig(instance, generationConfig);
    instance.setChatTemplateFlags(chatTemplateFlags);
    thinkOpenedByTemplate = chatTemplateFlags.enable_thinking === true;
    thinkClosedByTemplate = chatTemplateFlags.enable_thinking === false;
    streamBuffer = '';
    const generationFilter = createThinkingOffFilter();
    thinkingOffFilter = generationFilter;

    generationSawToken = false;
    let firstTokenTimedOut = false;
    const firstTokenWatchdog = setTimeout(() => {
      if (generationSawToken || llmInstance !== instance) return;
      firstTokenTimedOut = true;
      console.warn('No first token within budget, interrupting the turn');
      instance.interrupt();
    }, FIRST_TOKEN_TIMEOUT_MS);
    const startTime = performance.now();
    toolCallGate = toolGeneration ? createToolCallGate() : null;
    let finalResponse: Awaited<ReturnType<typeof instance.generate>>;
    try {
      finalResponse = await instance.generate(messages, {
        maxNewTokens: answerTokenLimit,
        tools: toolGeneration?.tools,
      });
    } catch (error) {
      toolCallGate = null;
      throw error;
    } finally {
      clearTimeout(firstTokenWatchdog);
    }
    if (thinkingOffFilter === generationFilter) {
      streamBuffer += gatedText(generationFilter.finish());
    }
    streamBuffer += gateTail();
    toolCallGate = null;
    if (thinkingOffFilter === generationFilter) {
      flushStreamNow();
    }
    if (firstTokenTimedOut) return NO_LLM_RESPONSE;
    const endTime = performance.now();
    const stalled = instance.lastGenerationStalled();

    reportPromptEstimateAccuracy(messages, instance);

    if (finalResponse) {
      const tokenCount = instance.getGeneratedTokenCount();
      const { timeToFirstToken, tokensPerSecond } = calculatePerformanceMetrics(
        startTime,
        endTime,
        get().performance.firstTokenTime,
        tokenCount
      );

      const response = thinkOpenedByTemplate
        ? withTemplateThinkOpener(finalResponse)
        : thinkClosedByTemplate
          ? cutThinkingOffAnswer(finalResponse).text
          : finalResponse;
      return {
        response,
        writtenText: thinkClosedByTemplate ? finalResponse : response,
        performance: { timeToFirstToken, tokensPerSecond, tokenCount },
        stalled,
      };
    }

    return { ...NO_LLM_RESPONSE, stalled };
  });
};

const withToolUses = (
  stats: RetrievalStats | undefined,
  uses: ToolUse[]
): RetrievalStats | undefined =>
  uses.length > 0 ? { ...stats, tools: uses } : stats;

const withToolGuidance = (
  messages: ExecutorchMessage[],
  guidance: string
): ExecutorchMessage[] => {
  if (messages[0]?.role !== 'system') {
    return [{ role: 'system', content: guidance }, ...messages];
  }
  const [system, ...rest] = messages;
  return [{ ...system, content: `${system.content}\n\n${guidance}` }, ...rest];
};

const generateRefinement = (
  messages: ExecutorchMessage[],
  get: () => LLMStore,
  window: Omit<TurnWindowChoice, 'thinkingEnabled'>
): Promise<LLMGenerationResult> => {
  const model = get().model;
  const prepared =
    model?.thinking && !usesTemplateThinkingSwitch(model)
      ? withNoThink(messages)
      : messages;
  return generateLLMResponse(
    prepared,
    get,
    undefined,
    chatTemplateFlagsFor(model, false),
    answerTokenLimitFor(model, prepared, window)
  )
    .then((result) => (result.stalled ? NO_LLM_RESPONSE : result))
    .catch((error) => {
      console.warn('Refinement generation failed, keeping the answer', error);
      return NO_LLM_RESPONSE;
    });
};

export const useLLMStore = create<LLMStore>((set, get) => ({
  isLoading: false,
  isGenerating: false,
  isProcessingPrompt: false,
  isRefining: false,
  isBenchmarking: false,
  isUtilityGenerating: false,
  db: null,
  generatingForChatId: null,
  generatingMessageLocalId: null,
  activeChatId: null,
  model: null,
  performance: {
    tokenCount: 0,
    firstTokenTime: 0,
  },
  activeChatMessages: [],
  activeChatDigest: null,
  activeChatDigestChatId: null,
  generationError: null,
  retryArmedForChatId: null,
  memoryStalls: {},

  setDB: (db) => set({ db }),

  setActiveChatId: async (chatId) => {
    const db = get().db;
    if (!db) {
      console.warn('Database not initialized');
      return;
    }
    //Once the user selects a chat room, we load the messages for that chat and set it as the active chat.
    if (chatId !== null) {
      const generatingHere = get().generatingForChatId === chatId;
      const holdsThisChat = get().activeChatMessages.some(
        (message) => message.chatId === chatId
      );
      if (generatingHere && holdsThisChat) {
        set({ activeChatId: chatId });
        return;
      }
      if (!useWebSearchStore.getState().isSearchingWeb) {
        useWebSearchStore.getState().resetTrace();
      }
      const [messageHistory, digest] = await Promise.all([
        getChatMessages(db, chatId),
        getChatDigest(db, chatId),
      ]);
      set({
        activeChatId: chatId,
        activeChatMessages: generatingHere
          ? [
              ...messageHistory,
              {
                ...buildAssistantPlaceholder(chatId, get().model),
                content: streamedSoFar,
              },
            ]
          : messageHistory,
        activeChatDigest: digest,
        activeChatDigestChatId: chatId,
      });
    } else {
      set({
        activeChatId: null,
        activeChatMessages: [],
        activeChatDigest: null,
        activeChatDigestChatId: null,
      });
    }
  },

  loadModel: async (model, hardReload: boolean = false) => {
    const { model: currentModel } = get();
    if (
      model.id === currentModel?.id &&
      sameFiles(model, instanceFiles) &&
      llmInstance &&
      !hardReload
    ) {
      return;
    }
    if (requiresUpdate(model)) {
      Toast.show({
        type: 'defaultToast',
        text1: modelNeedsUpdateCopy(model.modelName),
      });
      return;
    }
    const result = modelLoadChain.then(async () => {
      // TEMPORARY FIX (#437 A2): remove with utils/cpuSupport.ts.
      if (await cpuLacksLseAtomics()) {
        Toast.show({
          type: 'defaultToast',
          text1: UNSUPPORTED_CPU_REFUSAL,
        });
        return;
      }
      const network = model.isDownloaded
        ? null
        : await NetInfo.fetch().catch(() => null);
      if (network?.isConnected === false) {
        Toast.show({
          type: 'defaultToast',
          text1: 'Model cannot be loaded without internet connection.',
        });
        return;
      }
      await modelOffloadChain;
      await loadModelInstance(model, hardReload, set, get);
    });
    modelLoadChain = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  },

  runWithModelOffloaded: <T>(
    operation: () => Promise<T>,
    options: { restore?: boolean } = {}
  ): Promise<T> => {
    const result = modelOffloadChain.then(async () => {
      await waitForModelToBecomeIdle(get);

      const modelToRestore = get().model;
      const shouldRestore =
        options.restore !== false && !!llmInstance && !!modelToRestore;
      await unloadLLMWhenIdle();

      let operationResult!: T;
      let operationFailed = false;
      let operationError: unknown;
      try {
        operationResult = await operation();
      } catch (error) {
        operationFailed = true;
        operationError = error;
      }

      let restoreError: Error | null = null;
      if (
        shouldRestore &&
        modelToRestore &&
        get().model?.id === modelToRestore.id
      ) {
        await loadModelInstance(modelToRestore, true, set, get);
        if (!llmInstance) {
          restoreError = new Error('Failed to restore the language model');
        }
      }

      if (operationFailed) throw operationError;
      if (restoreError) throw restoreError;
      return operationResult;
    });

    modelOffloadChain = result.then(
      () => undefined,
      () => undefined
    );

    return result;
  },

  sendChatMessage: async (
    newMessage,
    chatId,
    buildSources,
    settings,
    imagePath,
    documentName,
    isRetry = false
  ) => {
    const { db, model: selectedModel } = get();
    if (!db || !selectedModel) {
      console.warn('LLM not ready or DB not set');
      return false;
    }
    let currentModel = selectedModel;
    if (
      get().isProcessingPrompt ||
      get().isGenerating ||
      get().isBenchmarking
    ) {
      console.warn('A turn is already in flight, rejecting the send');
      return false;
    }
    const turnStartedAt = performance.now();
    abandonBackgroundUtility();
    const activeChatMessages = isRetry
      ? withoutAbandonedAnswer(get().activeChatMessages, chatId)
      : get().activeChatMessages;
    appWasAwayDuringTurn = appIsAway;
    turnHeldUntilForeground = null;

    const abortController = new AbortController();
    sendAbortController = abortController;
    const stillOurs = () => sendAbortController === abortController;

    const tempUserId = -Date.now();
    const userMessage: Message = {
      id: tempUserId,
      localId: nextMessageLocalId(),
      role: 'user',
      content: newMessage,
      chatId,
      timestamp: Date.now(),
      imagePath,
      documentName,
    };
    const assistantPlaceholder = buildAssistantPlaceholder(
      chatId,
      currentModel
    );

    set((state) => ({
      generationError: null,
      memoryStalls: withoutMemoryStall(state.memoryStalls, chatId),
    }));
    updateChatStateForGeneration(set, 'start', {
      chatId,
      localId: assistantPlaceholder.localId,
      activeChatMessages: isRetry
        ? [...activeChatMessages, assistantPlaceholder]
        : [...activeChatMessages, userMessage, assistantPlaceholder],
    });

    let userMessagePersisted = isRetry;
    const markGenerationFailed = (
      error: unknown,
      {
        showToUser = true,
        unload = showToUser,
      }: { showToUser?: boolean; unload?: boolean } = {}
    ) => {
      if (unload) void unloadLLMWhenIdle();
      updateChatStateForGeneration(set, 'failed', {
        localId: assistantPlaceholder.localId,
      });

      if (!userMessagePersisted && !isRetry) {
        set((state) => ({
          activeChatMessages: state.activeChatMessages.filter(
            (message) => message.id !== tempUserId
          ),
        }));
      }

      if (!showToUser) return;
      const request: FailedGenerationRequest = {
        newMessage,
        chatId,
        buildSources,
        settings,
        imagePath,
        documentName,
        reusePersistedUser: userMessagePersisted,
      };
      armRetry(set, request);
      console.error('Chat sendMessage failed', error);
      if (appWasAwayDuringTurn) {
        turnHeldUntilForeground = request;
        if (!appIsAway) setTimeout(() => get().appReturnedToForeground(), 0);
        return;
      }
      if (get().activeChatId === chatId) {
        set({ generationError: { chatId, message: GENERATION_FAILED } });
      }
    };

    let persistedUserMessageId: number | null = null;

    const persistUserMessage = async () => {
      const userMessageId = await persistMessage(db, {
        role: 'user',
        content: newMessage,
        chatId,
        imagePath,
        documentName,
      });
      userMessagePersisted = true;
      persistedUserMessageId = userMessageId;
      set((state) => ({
        activeChatMessages: state.activeChatMessages.map((msg) =>
          msg.id === tempUserId ? { ...msg, id: userMessageId } : msg
        ),
      }));
    };

    const lastUserMessageId = () => {
      if (persistedUserMessageId !== null) return persistedUserMessageId;
      const ownMessages = get().activeChatMessages.filter(
        (message) => message.chatId === chatId && message.role === 'user'
      );
      const last = ownMessages[ownMessages.length - 1];
      return last && last.id > 0 ? last.id : null;
    };

    const clearTurnStopMark = async () => {
      const messageId = lastUserMessageId();
      if (messageId === null) return;
      try {
        await markMessageStopped(db, messageId, false);
        await markMessageCutShort(db, messageId, null);
      } catch (error) {
        console.error('Failed to clear the stopped turn', error);
        return;
      }
      set((state) => ({
        activeChatMessages: state.activeChatMessages.map((message) =>
          message.id === messageId
            ? { ...message, stoppedByUser: false, cutShortReason: undefined }
            : message
        ),
      }));
    };

    const markTurnStoppedByUser = async () => {
      armRetry(set, {
        newMessage,
        chatId,
        buildSources,
        settings,
        imagePath,
        documentName,
        reusePersistedUser: true,
      });
      const messageId = lastUserMessageId();
      if (messageId === null) return;
      try {
        await markMessageStopped(db, messageId);
      } catch (error) {
        console.error('Failed to record the stopped turn', error);
        return;
      }
      set((state) => ({
        activeChatMessages: state.activeChatMessages.map((message) =>
          message.id === messageId
            ? { ...message, stoppedByUser: true }
            : message
        ),
      }));
    };

    const markQuestionCutShortByMemory = async () => {
      const messageId = lastUserMessageId();
      if (messageId === null) return;
      try {
        await markMessageCutShort(db, messageId, MEMORY_CUT_SHORT);
      } catch (error) {
        console.error('Failed to record the turn a memory stall cut', error);
        return;
      }
      set((state) => ({
        activeChatMessages: state.activeChatMessages.map((message) =>
          message.id === messageId
            ? { ...message, cutShortReason: MEMORY_CUT_SHORT }
            : message
        ),
      }));
    };

    const settleMemoryStall = async (
      { response, performance: stalledPerformance }: LLMGenerationResult,
      sourceDocuments: SourceDocument[]
    ) => {
      void unloadLLMWhenIdle();
      const partial = response ? tidyVisibleAnswer(response) : '';
      if (carriesAnswer(partial)) {
        const cutShortAnswer: Message = {
          ...assistantPlaceholder,
          content: humanizeSourceReferences(
            stripSourceLabels(partial),
            sourceDocuments
          ),
          tokensPerSecond: stalledPerformance.tokensPerSecond,
          timeToFirstToken: stalledPerformance.timeToFirstToken,
          stoppedByUser: false,
          cutShortReason: MEMORY_CUT_SHORT,
        };
        const answerId = await persistMessage(db, cutShortAnswer);
        updateChatStateForGeneration(
          set,
          'complete',
          get().activeChatId === chatId
            ? {
                localId: assistantPlaceholder.localId,
                assistantMessage: { ...cutShortAnswer, id: answerId },
                timeToFirstToken: stalledPerformance.timeToFirstToken,
                tokensPerSecond: stalledPerformance.tokensPerSecond,
              }
            : undefined
        );
      } else {
        updateChatStateForGeneration(set, 'failed', {
          localId: assistantPlaceholder.localId,
        });
      }
      await markQuestionCutShortByMemory();
      armRetry(set, {
        newMessage,
        chatId,
        buildSources,
        settings,
        imagePath,
        documentName,
        reusePersistedUser: true,
      });
      set((state) => ({
        generationError: null,
        memoryStalls: { ...state.memoryStalls, [chatId]: currentModel.id },
      }));
    };

    if (isRetry) await clearTurnStopMark();

    await endsWhenStopped(
      Promise.all([modelLoadChain, utilityChain, nextTurnHeldUntil]),
      abortController.signal
    ).catch(() => undefined);
    const modelBecameIdle = await endsWhenStopped(
      waitForModelToBecomeIdleWithin(get, MODEL_IDLE_WAIT_LIMIT_MS),
      abortController.signal
    ).catch(() => true);
    if (!modelBecameIdle) {
      markGenerationFailed(new Error('The model stayed busy for too long'));
      return true;
    }
    const readyModel = get().model;
    if (!get().isProcessingPrompt) {
      if (!isRetry && !userMessagePersisted) {
        await persistUserMessage().catch((error) =>
          console.error('Failed to keep the interrupted message', error)
        );
      }
      markGenerationFailed(new Error('Stopped while waiting for the model'), {
        showToUser: false,
      });
      await markTurnStoppedByUser();
      return true;
    }
    if (!readyModel) {
      markGenerationFailed(new Error('No model was ready after the load'));
      return true;
    }
    if (readyModel.id !== currentModel.id) {
      currentModel = readyModel;
      assistantPlaceholder.modelName = readyModel.modelName;
      set((state) => ({
        activeChatMessages: state.activeChatMessages.map((msg) =>
          msg.id === -1 && msg.role === 'assistant' && msg.chatId === chatId
            ? { ...msg, modelName: readyModel.modelName }
            : msg
        ),
      }));
    }

    const openingWelcomeOfThisTurn = async (): Promise<string | null> => {
      await waitForSettingsHydration();
      const beforeThisQuestion = isRetry
        ? activeChatMessages.slice(
            0,
            activeChatMessages.findLastIndex((msg) => msg.role === 'user')
          )
        : activeChatMessages;
      return openingWelcomeFor({
        message: newMessage,
        earlierRoles: beforeThisQuestion.map((message) => message.role),
        hasAttachment: !!imagePath || !!documentName,
        customInstructions: useSettingsStore.getState().customSystemPrompt,
      });
    };

    try {
      if (!isRetry && !userMessagePersisted) {
        await persistUserMessage();
      }

      const openingWelcome = await openingWelcomeOfThisTurn();

      const built = openingWelcome
        ? NOTHING_GATHERED
        : await endsWhenStopped(
            buildSources(abortController.signal, currentModel),
            abortController.signal
          );
      const {
        context,
        sourceDocuments,
        preferredSourceDocuments,
        webIntent,
        webIntentKind,
        webSubQueries,
        webWeak,
        webSearchFailed,
        retrievalStats: gatheredRetrievalStats,
        recallSimilarities,
        answersFromDocument,
        ceilingTokens,
        conversationMemory = chosenConversationMemory(),
        toolSet,
      } = built;
      let memoryStats: ConversationMemoryStats | undefined;
      let toolUses: ToolUse[] = [];
      let readBrowsedSources: (answer: string) => SourceDocument[] = () => [];
      let toolEvidence = '';
      let turnToolResults = '';
      const recordMemoryStats = (stats: ConversationMemoryStats) => {
        memoryStats = stats;
      };
      const turnRetrievalStats = (): RetrievalStats | undefined =>
        withToolUses(
          memoryStats
            ? { ...gatheredRetrievalStats, memory: memoryStats }
            : gatheredRetrievalStats,
          toolUses
        );
      const showToolUses = (uses: ToolUse[]) => {
        toolUses = uses;
        if (get().activeChatId !== chatId) return;
        set((state) => ({
          activeChatMessages: state.activeChatMessages.map((msg) =>
            msg.localId === assistantPlaceholder.localId
              ? { ...msg, content: '', retrievalStats: turnRetrievalStats() }
              : msg
          ),
        }));
      };

      if (!get().isProcessingPrompt) {
        updateChatStateForGeneration(set, 'failed', {
          localId: assistantPlaceholder.localId,
        });
        if (abortController.signal.aborted) await markTurnStoppedByUser();
        return true;
      }

      const loadModelForTurn = (force: boolean) =>
        endsWhenStopped(
          get()
            .loadModel(currentModel, force)
            .then(() => waitForModelLoad(get)),
          abortController.signal
        );

      const preparedWelcomeOnly =
        openingWelcome !== null && cannotWriteWelcome(currentModel);

      if (!preparedWelcomeOnly) {
        await loadModelForTurn(
          isRetry &&
            llmInstance !== null &&
            llmInstance === instanceBehindFailedTurn
        );
        if (!llmInstance && get().isProcessingPrompt) {
          await loadModelForTurn(true);
        }
        if (!llmInstance) {
          throw new Error('Failed to load the language model');
        }
      }

      if (!get().isProcessingPrompt) {
        if (!preparedWelcomeOnly) unloadLLM();
        updateChatStateForGeneration(set, 'failed', {
          localId: assistantPlaceholder.localId,
        });
        if (abortController.signal.aborted) await markTurnStoppedByUser();
        return true;
      }

      await waitForSettingsHydration();

      const messagesWithSystemPrompt = prepareMessagesForLLM(
        get().activeChatMessages,
        context,
        settings,
        currentModel,
        {
          customSystemPrompt: useSettingsStore.getState().customSystemPrompt,
          preferredSourceDocuments: preferredSourceDocuments,
          sourceDocuments: sourceDocuments,
          budgetScale: 1,
          webIntent: webIntent,
          webIntentKind: webIntentKind,
          webSubQueries: webSubQueries,
          webWeak: webWeak,
          webSearchFailed: webSearchFailed,
          digest: digestForChat(get, chatId) ?? undefined,
          openingWelcome: openingWelcome ?? undefined,
          recallSimilarities,
          answersFromDocument,
          ceilingTokens,
          conversationMemory,
          onConversationMemory: recordMemoryStats,
        }
      );

      const lastPreparedMessage = messagesWithSystemPrompt.at(-1);
      const lastPreparedContent =
        typeof lastPreparedMessage?.content === 'string'
          ? lastPreparedMessage.content
          : JSON.stringify(lastPreparedMessage?.content ?? '');

      const seenSourceDocuments = restrictCitationsToContext(
        sourceDocuments ?? [],
        lastPreparedContent,
        preferredSourceDocuments ?? []
      );

      const webSourceDocuments = seenSourceDocuments.filter(
        (doc) => doc.kind === 'web'
      );
      if (webSourceDocuments.length > 0 && get().activeChatId === chatId) {
        set((state) => ({
          activeChatMessages: state.activeChatMessages.map((msg) =>
            msg.id === -1 && msg.role === 'assistant' && msg.chatId === chatId
              ? { ...msg, sourceDocuments: webSourceDocuments }
              : msg
          ),
        }));
      }

      const turnCarriesSources = context.some(
        (chunk) => chunk.trim().length > 0
      );
      const turnGenerationConfig = getGenerationConfigForModel(
        currentModel,
        turnCarriesSources
      );

      // Set generation state and generate response
      updateChatStateForGeneration(set, 'generating');
      const generationStartedAt = performance.now();
      let generation: Awaited<ReturnType<typeof generateLLMResponse>>;
      let effectivePrepared = messagesWithSystemPrompt;
      const generateTurnAnswer = (
        messages: ExecutorchMessage[],
        toolGeneration?: ToolGeneration
      ) =>
        generateLLMResponse(
          messages,
          get,
          turnGenerationConfig,
          chatTemplateFlagsFor(currentModel, !!settings.thinkingEnabled),
          answerTokenLimitFor(currentModel, messages, {
            memory: conversationMemory,
            thinkingEnabled: settings.thinkingEnabled,
            carriesSources: turnCarriesSources,
            ceilingTokens,
          }),
          toolGeneration
        );
      const generateWithTools = async (activeToolSet: ChatToolSet) => {
        const guided = withToolGuidance(
          messagesWithSystemPrompt,
          activeToolSet.guidance
        );
        const schemas = toolSchemasOf(activeToolSet);
        toolTurnVisibleAt = 0;
        setSignInPrompter((url, signal) =>
          askToSignInToSite(assistantPlaceholder.localId ?? -1, url, signal)
        );
        const loop = await runToolLoop({
          messages: guided,
          toolSet: activeToolSet,
          maxRounds: activeToolSet.maxRounds ?? MAX_TOOL_ROUNDS,
          remindStepsLeft: activeToolSet.maxRounds !== undefined,
          answerLanguageNote:
            activeToolSet.maxRounds !== undefined
              ? browsingAnswerNote(
                  answerLanguageOf(get().activeChatMessages),
                  get().activeChatMessages.findLast(
                    (message) => message.role === 'user'
                  )?.content ?? ''
                )
              : '',
          fitsPrompt: (messages) =>
            !currentModel ||
            estimatePromptTokens(promptTextOf(messages)) +
              (activeToolSet.promptReserveTokens ?? TOOL_TURN_RESERVE_TOKENS) <=
              getConversationWindowTokens(
                currentModel,
                conversationWindowFor(currentModel, {
                  memory: conversationMemory,
                  thinkingEnabled: settings.thinkingEnabled,
                  carriesSources: true,
                  ceilingTokens,
                })
              ),
          generate: (messages, withTools) =>
            generateTurnAnswer(messages, {
              tools: withTools ? schemas : undefined,
            }),
          isStopped: () => abortController.signal.aborted,
          onToolUses: showToolUses,
          confirmAction: (request) =>
            useToolConfirmationStore
              .getState()
              .ask(
                assistantPlaceholder.localId ?? -1,
                request,
                abortController.signal
              ),
          signal: abortController.signal,
          beforeAnswer: activeToolSet.beforeAnswer,
          callInstead: activeToolSet.callInstead,
          checkIn:
            activeToolSet.maxRounds !== undefined
              ? {
                  everyMs: WEB_AGENT_CHECK_IN_MS,
                  keepGoing: ({ elapsedMs, uses }) =>
                    askToKeepBrowsing(
                      assistantPlaceholder.localId ?? -1,
                      elapsedMs,
                      uses,
                      abortController.signal
                    ),
                }
              : undefined,
        }).finally(() => setSignInPrompter(null));
        if (loop.outcome === 'malformed') {
          console.warn('Malformed tool call, answered without tools', {
            call: loop.malformedCall?.slice(0, 200),
          });
        }
        effectivePrepared = [...guided, ...loop.exchange];
        toolUses = loop.uses;
        toolEvidence = [
          ...messagesWithSystemPrompt.filter(
            (message) => message.role === 'assistant'
          ),
          ...loop.exchange.filter((message) => message.role !== 'assistant'),
        ]
          .map((message) =>
            typeof message.content === 'string'
              ? message.content
              : JSON.stringify(message.content ?? '')
          )
          .join('\n');
        turnToolResults = loop.exchange
          .filter((message) => message.role !== 'assistant')
          .map((message) =>
            typeof message.content === 'string' ? message.content : ''
          )
          .join('\n');
        readBrowsedSources = (answer) =>
          activeToolSet.readSources?.(answer) ?? [];
        if (toolTurnVisibleAt > 0) streamFirstTokenTime = toolTurnVisibleAt;
        return loop.result;
      };
      try {
        if (preparedWelcomeOnly) {
          generation = { ...NO_LLM_RESPONSE, response: openingWelcome };
        } else if (toolSet) {
          generation = await generateWithTools(toolSet);
        } else {
          generation = await generateTurnAnswer(messagesWithSystemPrompt);
        }
      } catch (error) {
        if (abortController.signal.aborted || !stillOurs()) throw error;
        if (appWasAwayDuringTurn) throw error;
        console.warn(
          'Chat generation failed, retrying with a reduced prompt',
          error
        );
        updateChatStateForGeneration(set, 'generating');
        const browsingFailed = toolSet?.maxRounds !== undefined;
        effectivePrepared = prepareMessagesForLLM(
          get().activeChatMessages,
          context,
          settings,
          currentModel,
          {
            customSystemPrompt: useSettingsStore.getState().customSystemPrompt,
            preferredSourceDocuments: preferredSourceDocuments,
            sourceDocuments: sourceDocuments,
            budgetScale: 0.5,
            webIntent: webIntent,
            webSubQueries: webSubQueries,
            webWeak: webWeak,
            webSearchFailed: webSearchFailed || browsingFailed,
            digest: digestForChat(get, chatId) ?? undefined,
            openingWelcome: openingWelcome ?? undefined,
            recallSimilarities,
            answersFromDocument,
            ceilingTokens,
            conversationMemory,
            onConversationMemory: recordMemoryStats,
          }
        );
        generation = await generateLLMResponse(
          effectivePrepared,
          get,
          turnGenerationConfig,
          chatTemplateFlagsFor(currentModel, !!settings.thinkingEnabled),
          answerTokenLimitFor(currentModel, effectivePrepared, {
            memory: conversationMemory,
            thinkingEnabled: settings.thinkingEnabled,
            carriesSources: turnCarriesSources,
            ceilingTokens,
          })
        );
      }
      generation = {
        ...generation,
        performance: {
          ...generation.performance,
          timeToFirstToken: timeToFirstTokenSince(
            turnStartedAt,
            streamFirstTokenTime,
            generation.performance.timeToFirstToken
          ),
        },
      };
      const userStoppedTurn = !get().isGenerating;
      const stallCameFromMemory =
        generation.stalled && !userStoppedTurn && !appWasAwayDuringTurn;
      if (stallCameFromMemory && stillOurs()) {
        await settleMemoryStall(generation, sourceDocuments ?? []);
        return true;
      }

      const { response: rawResponse } = generation;
      let responsePerformance = generation.performance;
      let answerTokenCount = generation.performance.tokenCount;
      let finalResponse = rawResponse
        ? tidyVisibleAnswer(rawResponse)
        : rawResponse;
      let loopGuardTrimmed = !!rawResponse && finalResponse !== rawResponse;
      if (
        finalResponse &&
        !settings.thinkingEnabled &&
        !isRepetitionFromTheStart(unclosedThinkText(finalResponse).trim())
      ) {
        finalResponse = unclosedThinkAsAnswer(finalResponse);
      }
      if (finalResponse && toolUses.length > 0) {
        finalResponse = answerAfterNarration(finalResponse);
      }
      if (
        openingWelcome &&
        get().isGenerating &&
        strayedFromWelcome(finalResponse ?? '', openingWelcome)
      ) {
        console.warn('Welcome strayed from the example, using the example');
        finalResponse = openingWelcome;
        loopGuardTrimmed = false;
      }
      const currentQuestion = get().activeChatMessages.findLast(
        (msg) => msg.role === 'user'
      )?.content;
      const priorAnswerText = get()
        .activeChatMessages.slice(0, -1)
        .findLast((msg) => msg.role === 'assistant')?.content;
      const promptContext = sourcesBlockOf(
        ((last) =>
          typeof last?.content === 'string'
            ? last.content
            : JSON.stringify(last?.content ?? ''))(effectivePrepared.at(-1))
      );

      const welcomeTakesNoNudge = openingWelcome !== null;
      let nudged = welcomeTakesNoNudge;
      const answerRetries: AnswerRetry[] = [];

      const answerLanguage = answerLanguageOf(get().activeChatMessages);
      const continuedRetry = (prompt: string): ExecutorchMessage[] => [
        ...effectivePrepared,
        { role: 'assistant', content: finalResponse as string },
        {
          role: 'user',
          content: prompt + answerLanguageAnchor(answerLanguage),
        },
      ];
      const focusedRetry = (lines: string[]): ExecutorchMessage[] => [
        {
          role: 'system',
          content: focusedRetrySystemPrompt(answerLanguage),
        },
        {
          role: 'user',
          content:
            focusedEvidencePrompt(currentQuestion ?? '', lines) +
            answerLanguageAnchor(answerLanguage),
        },
      ];
      const evidenceRetry = (prompt: string): ExecutorchMessage[] => {
        const lines = evidenceLinesFor(currentQuestion, promptContext);
        return lines.length > 0 && !toolEvidence
          ? focusedRetry(lines)
          : continuedRetry(prompt);
      };

      const nudgeOnce = async (
        reason: string,
        messages: ExecutorchMessage[],
        stillBroken: (retried: string) => boolean,
        preserveDetail = false,
        timeBudgetMs = NUDGE_TIME_BUDGET_MS
      ): Promise<void> => {
        nudged = true;
        if (performance.now() - generationStartedAt > timeBudgetMs) {
          console.warn(`${reason}; skipped, the turn is over its time budget`);
          return;
        }
        console.warn(reason);
        suppressUtilityStreaming = true;
        set({ isRefining: true });
        let retryGeneration: Awaited<ReturnType<typeof generateLLMResponse>>;
        try {
          retryGeneration = await generateRefinement(messages, get, {
            memory: conversationMemory,
            carriesSources: turnCarriesSources,
            ceilingTokens,
          });
        } finally {
          suppressUtilityStreaming = false;
        }
        const retried = retryGeneration.response
          ? tidyVisibleAnswer(retryGeneration.response)
          : retryGeneration.response;
        if (!retried?.trim() || !get().isGenerating || stillBroken(retried)) {
          answerRetries.push({
            reason,
            raw: retryGeneration.response ?? null,
            accepted: false,
          });
          return;
        }
        if (
          preserveDetail &&
          typeof finalResponse === 'string' &&
          retryDropsGroundedDetail(finalResponse, retried)
        ) {
          console.warn(
            `${reason}; kept the first answer, the retry was thinner`
          );
          answerRetries.push({
            reason,
            raw: retryGeneration.response ?? null,
            accepted: false,
          });
          return;
        }
        answerRetries.push({
          reason,
          raw: retryGeneration.response ?? null,
          accepted: true,
        });
        finalResponse = retried;
        answerTokenCount = retryGeneration.performance.tokenCount;
        loopGuardTrimmed = retried !== retryGeneration.response;
      };

      if (
        !nudged &&
        get().isGenerating &&
        toolUses.length > 0 &&
        finalResponse &&
        showsItsWorking(finalResponse)
      ) {
        const draft = finalResponse;
        await nudgeOnce(
          'Answer shows its working, rewriting it as the final answer',
          [
            {
              role: 'system',
              content: finalAnswerSystemPrompt(answerLanguage),
            },
            {
              role: 'user',
              content:
                finalAnswerPrompt(currentQuestion ?? '', draftTail(draft)) +
                answerLanguageAnchor(answerLanguage),
            },
          ],
          (retried) =>
            showsItsWorking(retried) || retried.length >= draft.length,
          false,
          WRONG_LANGUAGE_TIME_BUDGET_MS
        );
        nudged = false;
      }
      const strayScript = (text: string) =>
        toolUses.length > 0 &&
        slipsIntoEastAsianScript(text, answerLanguage, currentQuestion ?? '');
      if (
        get().isGenerating &&
        finalResponse &&
        (isAnswerInOtherLanguage(finalResponse, answerLanguage) ||
          strayScript(finalResponse))
      ) {
        await nudgeOnce(
          'Answer in the wrong language, retrying once with a nudge',
          continuedRetry(WRONG_LANGUAGE_RETRY_PROMPT),
          (retried) =>
            isAnswerInOtherLanguage(retried, answerLanguage) ||
            strayScript(retried),
          false,
          WRONG_LANGUAGE_TIME_BUDGET_MS
        );
      }

      const unbackedPrices = (text: string): string[] =>
        toolEvidence
          ? pricesMissingFromEvidence(text, toolEvidence, currentQuestion ?? '')
          : [];
      if (
        !nudged &&
        get().isGenerating &&
        finalResponse &&
        unbackedPrices(finalResponse).length > 0
      ) {
        await nudgeOnce(
          'Answer states a price no tool result shows, retrying once',
          continuedRetry(
            unbackedPriceRetryPrompt(unbackedPrices(finalResponse))
          ),
          (retried) =>
            unbackedPrices(retried).length > 0 ||
            isAnswerInOtherLanguage(retried, answerLanguage)
        );
        if (finalResponse) {
          finalResponse = withoutUnbackedPrices(
            finalResponse,
            unbackedPrices(finalResponse)
          );
        }
      }

      const reducedAsFull = (text: string): string[] =>
        toolEvidence && currentQuestion
          ? reducedPricesGivenAsFull(text, toolEvidence, currentQuestion)
          : [];
      if (
        !nudged &&
        get().isGenerating &&
        finalResponse &&
        reducedAsFull(finalResponse).length > 0
      ) {
        await nudgeOnce(
          'Answer gives a reduced price as the normal one, retrying once',
          continuedRetry(reducedPriceRetryPrompt(reducedAsFull(finalResponse))),
          (retried) =>
            unbackedPrices(retried).length > 0 ||
            isAnswerInOtherLanguage(retried, answerLanguage)
        );
      }

      const leftOutResult = (text: string): number | null =>
        calculatorResultLeftOut(text, turnToolResults);
      const ignoredResult = finalResponse ? leftOutResult(finalResponse) : null;
      if (!nudged && get().isGenerating && ignoredResult !== null) {
        await nudgeOnce(
          'Answer does not state the calculator result, retrying once',
          continuedRetry(calculatorResultRetryPrompt(ignoredResult)),
          (retried) =>
            leftOutResult(retried) !== null ||
            unbackedPrices(retried).length > 0 ||
            isAnswerInOtherLanguage(retried, answerLanguage)
        );
      }

      if (
        !nudged &&
        get().isGenerating &&
        finalResponse &&
        isQuestionEchoAnswer(finalResponse, currentQuestion) &&
        !isAnswerInOtherLanguage(finalResponse, answerLanguage)
      ) {
        await nudgeOnce(
          'Question echoed back, retrying once with a nudge',
          continuedRetry(QUESTION_ECHO_RETRY_PROMPT),
          (retried) => isQuestionEchoAnswer(retried, currentQuestion)
        );
        if (
          finalResponse &&
          isQuestionEchoAnswer(finalResponse, currentQuestion)
        ) {
          finalResponse = noAnswerFallback(answerLanguage);
          loopGuardTrimmed = false;
        }
      }

      if (
        !nudged &&
        get().isGenerating &&
        finalResponse &&
        claimsMissingEvidenceItHas(
          finalResponse,
          currentQuestion,
          promptContext,
          webIntentKind
        )
      ) {
        await nudgeOnce(
          'Answer claims the sources are silent while they hold a figure, retrying once',
          evidenceRetry(EVIDENCE_PRESENT_RETRY_PROMPT),
          (retried) =>
            claimsMissingEvidenceItHas(
              retried,
              currentQuestion,
              promptContext,
              webIntentKind
            ) || isAnswerInOtherLanguage(retried, answerLanguage),
          true
        );
      }

      const ignoresEvidence = (text: string): boolean =>
        answerUsesNoRetrievedEvidence(text, currentQuestion, promptContext);
      const buriesFigure = (text: string): boolean =>
        buriesFigureContextOffers(
          text,
          currentQuestion,
          promptContext,
          webIntentKind
        );
      if (
        !nudged &&
        get().isGenerating &&
        finalResponse &&
        (ignoresEvidence(finalResponse) || buriesFigure(finalResponse))
      ) {
        const draft = finalResponse;
        const retryStatesWhatDraftLacks = (retried: string): boolean =>
          answerStatesFigure(retried, currentQuestion) &&
          !answerStatesFigure(draft, currentQuestion);
        await nudgeOnce(
          ignoresEvidence(finalResponse)
            ? 'Answer uses none of the evidence the sources carry, retrying once'
            : 'Answer buries the figure the sources offer, retrying once',
          evidenceRetry(SOURCES_COVER_TOPIC_RETRY_PROMPT),
          (retried) =>
            ((ignoresEvidence(retried) || buriesFigure(retried)) &&
              !retryStatesWhatDraftLacks(retried)) ||
            isAnswerInOtherLanguage(retried, answerLanguage),
          true
        );
      }

      if (
        !nudged &&
        get().isGenerating &&
        finalResponse &&
        isCircularNonAnswer(finalResponse) &&
        !isAnswerInOtherLanguage(finalResponse, answerLanguage)
      ) {
        await nudgeOnce(
          'Circular non-answer, retrying once with a nudge',
          continuedRetry(CIRCULAR_ANSWER_RETRY_PROMPT),
          isCircularNonAnswer
        );
      }

      const missingAspects = finalResponse
        ? aspectsMissingFromAnswer(finalResponse, webSubQueries, promptContext)
        : [];
      if (
        !nudged &&
        get().isGenerating &&
        finalResponse &&
        missingAspects.length > 0 &&
        !isDanglingListAnswer(finalResponse)
      ) {
        await nudgeOnce(
          'Answer skips an aspect the sources cover, retrying once with a nudge',
          continuedRetry(aspectCoverageRetryPrompt(missingAspects)),
          (retried) =>
            aspectsMissingFromAnswer(retried, webSubQueries, promptContext)
              .length > 0,
          true
        );
      }

      if (
        !nudged &&
        get().isGenerating &&
        finalResponse &&
        (isDanglingListAnswer(finalResponse) ||
          (loopGuardTrimmed && endsInsideList(finalResponse))) &&
        !isQuestionEchoAnswer(finalResponse, currentQuestion) &&
        !isAnswerInOtherLanguage(finalResponse, answerLanguage)
      ) {
        console.warn(
          'Dangling list answer, retrying once with a continuation nudge'
        );
        updateChatStateForGeneration(set, 'generating');
        const continuationPrompt =
          DANGLING_LIST_CONTINUATION_PROMPT +
          answerLanguageAnchor(answerLanguage);
        const continuationGeneration = await generateRefinement(
          [
            ...effectivePrepared,
            { role: 'assistant', content: finalResponse },
            { role: 'user', content: continuationPrompt },
          ],
          get,
          {
            memory: conversationMemory,
            carriesSources: turnCarriesSources,
            ceilingTokens,
          }
        );
        const continuationResponse = continuationGeneration.response
          ? truncateAtRepeatedClause(
              normalizeModelText(continuationGeneration.response)
            )
          : continuationGeneration.response;
        answerRetries.push({
          reason: 'Dangling list answer, continuation nudge',
          raw: continuationGeneration.response ?? null,
          accepted: !!continuationResponse?.trim(),
        });
        if (continuationResponse?.trim()) {
          finalResponse = joinContinuation(
            finalResponse,
            continuationResponse.trim()
          );
          answerTokenCount += continuationGeneration.performance.tokenCount;
          responsePerformance = {
            ...continuationGeneration.performance,
            timeToFirstToken: responsePerformance.timeToFirstToken,
          };
        }
      }

      void recordAnswerTrace({
        shape: {
          generating: get().isGenerating,
          dangling: !!finalResponse && isDanglingListAnswer(finalResponse),
          circular: !!finalResponse && isCircularNonAnswer(finalResponse),
          nudged,
        },
        question: currentQuestion ?? '',
        raw: rawResponse ?? '',
        tidied: rawResponse ? tidyVisibleAnswer(rawResponse) : '',
        retries: answerRetries,
        final: finalResponse ?? '',
        systemPromptChars: ((first) =>
          typeof first?.content === 'string' ? first.content.length : 0)(
          effectivePrepared[0]
        ),
      });

      if (finalResponse && carriesAnswer(finalResponse)) {
        const humanizedText = humanizeSourceReferences(
          stripSourceLabels(
            openingWelcome
              ? finalResponse
              : stripEchoedQuestionPrefix(finalResponse, currentQuestion)
          ),
          sourceDocuments ?? []
        );
        const browsedSources = readBrowsedSources(humanizedText);
        const humanizedResponse = citePricesBySource(
          humanizedText,
          browsedSources
        );
        const effectiveLast = effectivePrepared.at(-1);
        const effectiveContent =
          typeof effectiveLast?.content === 'string'
            ? effectiveLast.content
            : JSON.stringify(effectiveLast?.content ?? '');
        const effectiveSeen =
          effectivePrepared === messagesWithSystemPrompt
            ? seenSourceDocuments
            : restrictCitationsToContext(
                sourceDocuments ?? [],
                effectiveContent,
                preferredSourceDocuments ?? []
              );
        const citedSourceDocuments =
          browsedSources.length > 0
            ? browsedSources
            : pickCitationsByAnswer(
                effectiveSeen,
                humanizedResponse,
                preferredSourceDocuments ?? [],
                sourcesPresentInContext(effectiveContent),
                currentQuestion
              );
        const groundingCaveats = context.some((chunk) => chunk.trim())
          ? detectGroundingCaveats(
              humanizedResponse,
              currentQuestion,
              effectiveContent,
              priorAnswerText
            )
          : [];
        const stoppedByUser = !get().isGenerating;
        const assistantMessageId = await persistMessage(db, {
          ...assistantPlaceholder,
          content: humanizedResponse,
          sourceDocuments: citedSourceDocuments,
          groundingCaveats,
          tokensPerSecond: responsePerformance.tokensPerSecond,
          timeToFirstToken: responsePerformance.timeToFirstToken,
          retrievalStats: turnRetrievalStats(),
          stoppedByUser,
        });

        if (!stillOurs()) {
          armRetry(set, null);
        } else if (get().activeChatId === chatId) {
          updateChatStateForGeneration(set, 'complete', {
            localId: assistantPlaceholder.localId,
            assistantMessage: {
              ...assistantPlaceholder,
              id: assistantMessageId,
              content: humanizedResponse,
              sourceDocuments: citedSourceDocuments,
              groundingCaveats,
              tokensPerSecond: responsePerformance.tokensPerSecond,
              timeToFirstToken: responsePerformance.timeToFirstToken,
              retrievalStats: turnRetrievalStats(),
              stoppedByUser,
            },
            timeToFirstToken: responsePerformance.timeToFirstToken,
            tokensPerSecond: responsePerformance.tokensPerSecond,
          });
        } else {
          updateChatStateForGeneration(set, 'complete');
        }
        armRetry(set, null);
        set({ generationError: null });
        promptReviewAfterAnswer(
          {
            stoppedByUser,
            tokensPerSecond: responsePerformance.tokensPerSecond,
            cannedReply: !!openingWelcome,
          },
          () => !get().isGenerating && !get().isLoading
        );
        if (!openingWelcome) {
          countFinishedAnswer(db, {
            chatId,
            messageId: assistantMessageId,
            modelName: assistantPlaceholder.modelName ?? '',
            tokens: answerTokenCount,
            words: countWords(humanizedResponse),
            tokensPerSecond: responsePerformance.tokensPerSecond,
          });
        }

        if (stoppedByUser) {
          armRetry(set, {
            newMessage,
            chatId,
            buildSources,
            settings,
            imagePath,
            documentName,
            reusePersistedUser: true,
          });
        }

        if (!stoppedByUser && !openingWelcome) {
          const previousDigest = digestForChat(get, chatId);
          updateConversationDigest(
            (messages) =>
              get().generateUtility(messages, {
                background: true,
                isComplete: digestReplyIsComplete,
              }),
            previousDigest,
            currentQuestion ?? '',
            humanizedResponse
          ).then((digest) => {
            void setChatDigest(db, chatId, digest);
            if (get().activeChatId === chatId) {
              set({
                activeChatDigest: digest,
                activeChatDigestChatId: chatId,
              });
            }
          });
        }
      } else if (stillOurs()) {
        const wasInterrupted = !get().isGenerating && !get().isProcessingPrompt;
        markGenerationFailed(new Error(describeGenerationFailure()), {
          unload: false,
          showToUser: !wasInterrupted,
        });
        if (wasInterrupted) await markTurnStoppedByUser();
      }
    } catch (e) {
      if (stillOurs()) {
        const wasInterrupted = !get().isGenerating && !get().isProcessingPrompt;
        markGenerationFailed(e, { showToUser: !wasInterrupted });
        if (wasInterrupted) await markTurnStoppedByUser();
      }
    } finally {
      if (stillOurs()) sendAbortController = null;
    }
    return true;
  },

  retryLastGeneration: async () => {
    const request = failedGenerationRequest;
    if (
      !request ||
      get().isGenerating ||
      get().isProcessingPrompt ||
      get().activeChatId !== request.chatId
    ) {
      return;
    }

    await get().sendChatMessage(
      request.newMessage,
      request.chatId,
      request.buildSources,
      request.settings,
      request.imagePath,
      request.documentName,
      request.reusePersistedUser
    );
  },

  appLeftForeground: () => {
    appIsAway = true;
    if (get().isGenerating || get().isProcessingPrompt) {
      appWasAwayDuringTurn = true;
    }
  },

  appWentToBackground: () => {
    get().appLeftForeground();
    appIsInBackground = true;
    releaseModelOnceIdleInBackground(get);
  },

  appReturnedToForeground: () => {
    appIsAway = false;
    appIsInBackground = false;
    cancelBackgroundRelease();
    const held = turnHeldUntilForeground;
    turnHeldUntilForeground = null;
    if (!held || failedGenerationRequest !== held) return;

    const { activeChatId, isGenerating, isProcessingPrompt } = get();
    if (activeChatId !== held.chatId) return;
    if (isGenerating || isProcessingPrompt) return;
    get()
      .retryLastGeneration()
      .catch((error) => {
        console.error('Failed to resume the turn the background cut', error);
        set({
          generationError: { chatId: held.chatId, message: GENERATION_FAILED },
        });
      });
  },

  sendEventMessage: async (chatId: number, content: string) => {
    const db = get().db;
    if (!db) return;

    const eventMessage: Omit<Message, 'id'> = {
      role: 'event',
      content: content,
      chatId,
      timestamp: Date.now(),
    };

    const eventMessageId = await persistMessage(db, eventMessage);

    set((state) => ({
      activeChatMessages: [
        ...state.activeChatMessages,
        { ...eventMessage, id: eventMessageId },
      ],
    }));
  },

  runBenchmark: async () => {
    if (
      get().isGenerating ||
      get().isProcessingPrompt ||
      get().isBenchmarking ||
      get().isUtilityGenerating
    ) {
      return;
    }
    let benchmarkedModel: Model | null = null;
    let runPeakMemory = 0;
    const memoryTracker = createMemoryTracker((usedMemory) => {
      if (usedMemory > runPeakMemory) runPeakMemory = usedMemory;
    });

    try {
      resetStreamState();
      set({
        isGenerating: true,
        performance: { tokenCount: 0, firstTokenTime: 0 },
        isBenchmarking: true,
      });
      await modelWarmup;
      const instance = llmInstance;
      if (!instance || !get().model) {
        return;
      }

      memoryTracker.start();
      benchmarkTokenBudget = BENCHMARK_TOKEN_TARGET;
      benchmarkedModel = get().model;
      if (benchmarkedModel) {
        applyGenerationConfig(instance, {
          ...getGenerationConfigForModel(benchmarkedModel),
          ...BENCHMARK_GENERATION_CONFIG,
        });
        instance.setChatTemplateFlags(
          chatTemplateFlagsFor(benchmarkedModel, false)
        );
      }

      return await withExclusiveRunner(async (isCancelled) => {
        if (llmInstance !== instance || isCancelled()) return;
        const startTime = performance.now();
        await instance.generate([
          {
            role: 'system',
            content:
              "/no_think Copy the text provided by user, don't think, just copy.",
          },
          { role: 'user', content: BENCHMARK_PROMPT },
        ]);
        const endTime = performance.now();
        memoryTracker.stop();

        const { totalTime, timeToFirstToken, tokensPerSecond } =
          calculatePerformanceMetrics(
            startTime,
            endTime,
            streamFirstTokenTime,
            instance.getGeneratedTokenCount()
          );

        if (tokensPerSecond <= 0) return undefined;

        return {
          totalTime,
          timeToFirstToken,
          tokensPerSecond,
          tokensGenerated: instance.getGeneratedTokenCount(),
          peakMemory: runPeakMemory,
        };
      });
    } catch {
      return undefined;
    } finally {
      benchmarkTokenBudget = null;
      if (llmInstance && benchmarkedModel) {
        applyGenerationConfig(
          llmInstance,
          getGenerationConfigForModel(benchmarkedModel)
        );
      }
      memoryTracker.stop();
      set({ isGenerating: false, isBenchmarking: false });
    }
  },

  generateUtility: (messages, options) => {
    if (
      !llmInstance ||
      get().isLoading ||
      get().isGenerating ||
      get().isBenchmarking ||
      get().isUtilityGenerating
    ) {
      return Promise.resolve('');
    }
    latestUtilityRun = startUtilityRun(options);
    const run = runUtilityGeneration(
      set,
      llmInstance,
      messages,
      get().model,
      latestUtilityRun
    );
    utilityChain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  },

  interrupt: () => {
    sendAbortController?.abort();
    cancelQueuedRunnerWork();
    const state = get();
    if ((state.isGenerating || state.isUtilityGenerating) && llmInstance) {
      llmInstance.interrupt();
    }

    if (state.isProcessingPrompt && !state.isGenerating) {
      useWebSearchStore.getState().setSearchingWeb(false);
      updateChatStateForGeneration(set, 'failed');
      return;
    }

    if (state.isGenerating || state.isProcessingPrompt) {
      const stoppedLocalId = state.generatingMessageLocalId;
      set((current) => ({
        isGenerating: false,
        isProcessingPrompt: false,
        generatingForChatId: null,
        generatingMessageLocalId: null,
        activeChatMessages:
          stoppedLocalId === null
            ? current.activeChatMessages
            : current.activeChatMessages.map((message) =>
                message.localId === stoppedLocalId
                  ? { ...message, stoppedByUser: true }
                  : message
              ),
      }));
    }
  },

  refreshActiveChatMessages: async () => {
    const { db, activeChatId } = get();
    if (!db || !activeChatId) return;

    const messageHistory = await getChatMessages(db, activeChatId);
    set({ activeChatMessages: messageHistory });
  },
}));

onModelFilesReplaced((updated) => {
  if (useLLMStore.getState().model?.id === updated.id) {
    useLLMStore.setState({ model: updated });
  }
});
