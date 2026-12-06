import { unlink } from '@dr.pogodin/react-native-fs';
import { Platform } from 'react-native';
import type { OPSQLiteVectorStore } from '@react-native-rag/op-sqlite';
import DeviceInfo from 'react-native-device-info';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import type { SQLiteDatabase } from 'expo-sqlite';
import {
  createChat,
  deleteMessagesAfter,
  getChatDigest,
  getChatMessages,
  getChatSettings,
  persistMessage,
  type ChatSettings,
} from '../../database/chatRepository';
import type { Model } from '../../database/modelRepository';
import { useChatStore } from '../../store/chatStore';
import {
  useDevBenchmarkStore,
  type QueuedModelState,
} from '../../store/devBenchmarkStore';
import {
  isModelBusy,
  setGenerationSeed,
  setGenerationTemperature,
  unloadLLMWhenIdle,
  useLLMStore,
  type BenchmarkOptions,
} from '../../store/llmStore';
import { useSettingsStore } from '../../store/settingsStore';
import { getGenerationConfigForModel } from '../../constants/default-models';
import { createMemoryTracker } from '../memoryTracker';
import { modelContextCapacity } from '../modelContextCapacity';
import { useModelStore } from '../../store/modelStore';
import { useSourceStore } from '../../store/sourceStore';
import { useWebSearchStore } from '../../store/webSearchStore';
import {
  createSourceBuilder,
  type BuildSources,
} from '../../components/chat-screen/send/createSourceBuilder';
import type { Attachment } from '../../hooks/useAttachment';
import type { LFMEmbeddings } from '../lfmEmbeddings';
import { removeDocumentFromKeywordIndex } from '../../database/keywordIndex';
import { listenToAnswerTraces, type AnswerTrace } from '../answerTrace';
import { getConversationTokenBudget } from '../../constants/context-window';
import { getDeviceMemoryGB } from '../modelCompatibility';
import { isDeviceOnline } from '../network';
import {
  isCannedAnswer,
  runTurnChecks,
  verdictAfterRetry,
  verdictOf,
  worstVerdict,
} from './checks';
import {
  benchmarkableModels,
  modelsForMode,
  noRoomToDownload,
  smallestFirst,
} from './inventory';
import {
  closeAbandonedReports,
  closeRun,
  compareWithPreviousRuns,
  hasFinishedTurns,
  isModelTested,
  isScenarioDone,
  resumableReport,
  saveRunReport,
  type SavedReport,
} from './report';
import { applyRunToRecords } from './records';
import { loadRecordBook, saveRecordBook } from './recordsStorage';
import { runReverbPhase, startingReverbResult } from './reverbPhase';
import {
  fixesConversationMemory,
  runsBaseSet,
  runsExtended,
  runsReadAloud,
  runsStandardSuites,
  runsVariants,
  standardScenariosFor,
  standardTurnsFor,
} from './modePlan';
import { DEV_BENCHMARK_SCENARIOS, retryTimeoutMs } from './scenarios';
import { setWebSearchOverride } from '../web/searchOverride';
import { deviceKeyOf } from './deviceKey';
import { WebFixtureSearchProvider } from './webFixtureProvider';
import { catalogIdOf, REFERENCE_MODEL_IDS } from './modelKeys';
import { getMemoryFootprintBytes } from '../../modules/memory-probe';
import { gateScore, SCORE_VERSION } from './score';
import { SCENARIO_SET_VERSION, suiteHashFor } from './suite';
import { needleFitsBudget } from './standard/needle';
import {
  stampTelemetry,
  waitForCoolDown,
  lowestAvailableMemory,
} from './deviceTelemetry';
import { extendedScore } from './extended/results';
import { SUSTAINED_MODEL_COUNT } from './extended/speed';
import { runSpeedProtocol, runSustainedDecode } from './extendedPhase';
import { suiteStampsFor } from './standard/stamps';
import {
  variantPlanFor,
  variantTurnCount,
  WIDE_BASE_MEMORY,
  type Variant,
} from './variants';
import {
  REPORT_SCHEMA_VERSION,
  type BenchmarkMode,
  type WebSource,
  type BenchmarkRun,
  type DeviceSummary,
  type ModelResult,
  type Scenario,
  type ScenarioResult,
  type ScenarioTurn,
  type TurnAttempt,
  type TurnObservation,
  type TurnResult,
  type Verdict,
} from './types';

const KEEP_AWAKE_TAG = 'dev-benchmark';
const CHAT_TITLE_PREFIX = 'Dev benchmark';
export const DEV_BENCHMARK_SEED = 1016;

let runSeed = DEV_BENCHMARK_SEED;
const retrySeedOf = (seed: number): number => seed + 1;

const DIGEST_SETTLE_TIMEOUT_MS = 15_000;
const DIGEST_POLL_MS = 250;
const MODEL_IDLE_POLL_MS = 100;

let stopRequested = false;
let wakeModelQueue: (() => void) | null = null;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const elapsedSince = (startedAt: number): number =>
  Math.round(performance.now() - startedAt);

const hardwareModelNow = (): string =>
  Platform.OS === 'ios' ? DeviceInfo.getDeviceId() : DeviceInfo.getModel();

const describeDevice = (): DeviceSummary => ({
  id: DeviceInfo.getUniqueIdSync(),
  name: DeviceInfo.getModel(),
  hardwareModel: hardwareModelNow(),
  platform: Platform.OS,
  osVersion: DeviceInfo.getSystemVersion(),
  ramGB: Math.round(getDeviceMemoryGB() * 10) / 10,
});

const setActivity = (activity: string) =>
  useDevBenchmarkStore.setState({ activity });

const setQueueState = (model: Model, state: QueuedModelState) =>
  useDevBenchmarkStore.setState((current) => ({
    queue: current.queue.map((entry) =>
      entry.modelId === model.id ? { ...entry, state } : entry
    ),
  }));

const snapshotOf = (run: BenchmarkRun): BenchmarkRun =>
  JSON.parse(JSON.stringify(run)) as BenchmarkRun;

const scoreRun = (run: BenchmarkRun): void => {
  if (runsBaseSet(run.mode)) run.score = gateScore(run);
  if (runsExtended(run.mode)) run.extendedScore = extendedScore(run);
};

const publish = async (run: BenchmarkRun): Promise<void> => {
  scoreRun(run);
  useDevBenchmarkStore.setState({ run: snapshotOf(run) });
  try {
    const reportPath = await saveRunReport(run);
    useDevBenchmarkStore.setState({ reportPath });
  } catch (error) {
    console.warn(`Dev benchmark report not saved ${String(error)}`);
  }
};

const NO_SOURCES: BuildSources = async () => ({ context: [] });

interface DocumentTools {
  vectorStore: OPSQLiteVectorStore;
  embeddings: LFMEmbeddings | null;
}

let documentTools: DocumentTools | null = null;

const withEmbeddingModel = <T>(
  tools: DocumentTools,
  work: () => Promise<T>
): Promise<T> =>
  tools.embeddings
    ? useLLMStore
        .getState()
        .runWithModelOffloaded(
          () => tools.embeddings!.runWithLoadedModel(work),
          {
            restore: false,
          }
        )
    : work();

const indexScenarioDocument = async (
  scenario: Scenario
): Promise<number | null> => {
  if (!scenario.document || !documentTools) return null;
  const tools = documentTools;
  const { name, text } = scenario.document;
  const result = await withEmbeddingModel(tools, () =>
    useSourceStore
      .getState()
      .addSource(
        { name, type: 'txt', size: text.length },
        name,
        tools.vectorStore,
        tools.embeddings,
        undefined,
        undefined,
        text
      )
  );
  return result.success && result.sourceId !== undefined
    ? result.sourceId
    : null;
};

const removeScenarioDocument = async (sourceId: number): Promise<void> => {
  if (documentTools) {
    const { vectorStore } = documentTools;
    await vectorStore.delete({
      predicate: (value) => value.metadata?.documentId === sourceId,
    });
    await removeDocumentFromKeywordIndex(vectorStore.db, sourceId);
  }
  const source = useSourceStore
    .getState()
    .sources.find((item) => item.id === sourceId);
  if (source) await useSourceStore.getState().deleteSource(source);
};

const documentNameOf = (sourceId: number): string =>
  useSourceStore.getState().sources.find((source) => source.id === sourceId)
    ?.name ?? '';

const documentAttachment = (sourceId: number): Attachment => ({
  id: `dev-benchmark-${sourceId}`,
  type: 'document',
  uri: '',
  name: documentNameOf(sourceId),
  status: 'ready',
  sourceId,
});

const turnSources = async (
  db: SQLiteDatabase,
  chatId: number,
  settings: ChatSettings,
  sourceId: number | null,
  attachedHere: boolean,
  userInput: string
): Promise<BuildSources> => {
  const llm = useLLMStore.getState();
  const attached = sourceId !== null && attachedHere;
  return createSourceBuilder({
    targetChatId: chatId,
    userInput,
    attachments: attached ? [documentAttachment(sourceId)] : undefined,
    history: await getChatMessages(db, chatId),
    enabledSources: sourceId !== null && !attachedHere ? [sourceId] : [],
    systemPrompt: settings.systemPrompt,
    thinkingEnabled: settings.thinkingEnabled ?? false,
    vectorStore: documentTools?.vectorStore ?? null,
    embeddings: documentTools?.embeddings ?? null,
    runWithModelOffloaded: llm.runWithModelOffloaded,
    enableSource: async () => {},
  });
};

const newModelResult = (model: Model): ModelResult => ({
  modelId: model.id,
  catalogId: catalogIdOf(model.modelName),
  modelName: model.modelName,
  modelSizeGB: model.modelSize ?? null,
  verdict: 'pass',
  scenarios: [],
});

const skipModel = async (
  run: BenchmarkRun,
  model: Model,
  reason: string
): Promise<void> => {
  run.models.push({
    ...newModelResult(model),
    verdict: 'warn',
    skippedReason: reason,
  });
  setQueueState(model, 'skipped');
  await publish(run);
};

const createModelQueue = (initial: Model[]) => {
  const waiting = [...initial].sort(smallestFirst);
  let closed = false;
  const wake = () => {
    wakeModelQueue?.();
    wakeModelQueue = null;
  };
  return {
    add: (model: Model) => {
      waiting.push(model);
      waiting.sort(smallestFirst);
      wake();
    },
    close: () => {
      closed = true;
      wake();
    },
    next: async (): Promise<Model | null> => {
      while (waiting.length === 0 && !closed && !stopRequested) {
        await new Promise<void>((resolve) => {
          wakeModelQueue = resolve;
        });
      }
      return stopRequested ? null : (waiting.shift() ?? null);
    },
  };
};

type ModelQueue = ReturnType<typeof createModelQueue>;

const downloadMissingModels = async (
  run: BenchmarkRun,
  missing: Model[],
  queue: ModelQueue
): Promise<void> => {
  const online = missing.length > 0 && (await isDeviceOnline());
  for (const model of missing) {
    if (stopRequested) break;
    if (!online) {
      await skipModel(run, model, 'not downloaded and the device is offline');
      continue;
    }
    const noRoom = noRoomToDownload(
      model,
      await DeviceInfo.getFreeDiskStorage()
    );
    if (noRoom) {
      await skipModel(run, model, noRoom);
      continue;
    }
    setQueueState(model, 'downloading');
    await useModelStore.getState().downloadModel(model);
    if (stopRequested) break;
    const downloaded = useModelStore
      .getState()
      .models.find((candidate) => candidate.id === model.id);
    if (downloaded?.isDownloaded) {
      setQueueState(model, 'ready');
      queue.add(downloaded);
    } else {
      await skipModel(run, model, 'the download failed');
    }
  }
  queue.close();
};

const waitForDigestUpdate = async (
  db: SQLiteDatabase,
  chatId: number,
  digestBefore: string | null
): Promise<void> => {
  const startedAt = performance.now();
  while (performance.now() - startedAt < DIGEST_SETTLE_TIMEOUT_MS) {
    if ((await getChatDigest(db, chatId)) !== digestBefore) return;
    await sleep(DIGEST_POLL_MS);
  }
};

const waitForIdleModel = async (timeoutMs: number): Promise<boolean> => {
  const startedAt = performance.now();
  while (isModelBusy()) {
    if (performance.now() - startedAt >= timeoutMs) return false;
    await sleep(MODEL_IDLE_POLL_MS);
  }
  return true;
};

const settleModel = async (timeoutMs: number): Promise<void> => {
  if (await waitForIdleModel(timeoutMs)) return;
  useLLMStore.getState().interrupt();
  await waitForIdleModel(timeoutMs);
};

interface ObservedTurn {
  attempt: TurnAttempt;
  cutByStop: boolean;
}

const observeTurn = async (
  db: SQLiteDatabase,
  chatId: number,
  settings: ChatSettings,
  turn: ScenarioTurn,
  turnTimeoutMs: number,
  buildSources: BuildSources = NO_SOURCES,
  documentName?: string
): Promise<ObservedTurn> => {
  await settleModel(turnTimeoutMs);
  const llm = useLLMStore.getState();
  await llm.setActiveChatId(chatId);
  const lastKeptId = (await getChatMessages(db, chatId)).at(-1)?.id ?? 0;
  const traces: AnswerTrace[] = [];
  const stopListening = listenToAnswerTraces((trace) => {
    if (trace.chatId === chatId) traces.push(trace);
  });
  const timeout = setTimeout(
    () => useLLMStore.getState().interrupt(),
    turnTimeoutMs
  );
  const startedAt = performance.now();
  let sendError: string | null = null;
  try {
    const accepted = await llm.sendChatMessage(
      turn.prompt,
      chatId,
      buildSources,
      settings,
      undefined,
      documentName
    );
    if (!accepted) sendError = 'the send was rejected';
  } catch (error) {
    sendError = String(error);
  } finally {
    clearTimeout(timeout);
    stopListening();
  }
  const turnMs = elapsedSince(startedAt);
  const storeError = useLLMStore.getState().generationError;
  const answer = (await getChatMessages(db, chatId)).find(
    (message) => message.id > lastKeptId && message.role === 'assistant'
  );
  const trace = traces.at(-1);
  const observed: Omit<TurnObservation, 'turn' | 'turnTimeoutMs'> = {
    raw: trace?.raw ?? '',
    tidied: trace?.tidied ?? '',
    final: answer?.content ?? '',
    traceFinal: trace?.final ?? '',
    retries: trace?.retries ?? [],
    generationError:
      sendError ?? (storeError?.chatId === chatId ? storeError.message : null),
    timings: {
      ttftMs: answer?.timeToFirstToken ?? null,
      tokPerS: answer?.tokensPerSecond ?? null,
      turnMs,
    },
  };
  const cutByStop =
    stopRequested &&
    (answer?.stoppedByUser === true ||
      !observed.final.trim() ||
      observed.generationError !== null);
  return {
    attempt: {
      ...observed,
      systemChars: trace?.systemPromptChars ?? 0,
      promptMessages: trace?.promptMessages ?? 0,
      findings: runTurnChecks({ ...observed, turn, turnTimeoutMs }),
      canned: isCannedAnswer(observed),
    },
    cutByStop,
  };
};

const restoreFinishedTurns = async (
  db: SQLiteDatabase,
  chatId: number,
  model: Model,
  finished: TurnResult[]
): Promise<void> => {
  for (const turn of finished) {
    await persistMessage(db, {
      chatId,
      role: 'user',
      content: turn.prompt,
      modelName: model.modelName,
    });
    await persistMessage(db, {
      chatId,
      role: 'assistant',
      content: turn.attempts.at(-1)?.final ?? '',
      modelName: model.modelName,
    });
  }
};

const lastMessageId = async (
  db: SQLiteDatabase,
  chatId: number
): Promise<number> => (await getChatMessages(db, chatId)).at(-1)?.id ?? 0;

const runScenario = async (
  db: SQLiteDatabase,
  run: BenchmarkRun,
  model: Model,
  scenario: Scenario,
  result: ScenarioResult,
  variantLabel?: string
): Promise<void> => {
  const shownTitle = variantLabel
    ? `${scenario.title} (${variantLabel})`
    : scenario.title;
  const chatId = await createChat(
    db,
    `${CHAT_TITLE_PREFIX}: ${shownTitle}`,
    model.id,
    model.systemPrompt
  );
  if (!chatId) {
    result.error = 'the benchmark chat could not be created';
    result.verdict = 'fail';
    return;
  }
  let digestBeforeLastTurn: string | null = null;
  let lastTurnAnswered = false;
  let documentSourceId: number | null = null;
  const challengePolicyBefore = useWebSearchStore.getState().challengePolicy;
  try {
    const settings = await getChatSettings(db, chatId);
    if (scenario.web) {
      setWebSearchOverride(
        run.webSource === 'fixture' ? new WebFixtureSearchProvider() : null
      );
      useWebSearchStore.getState().setEnabled(chatId, true);
      useWebSearchStore.getState().updateChallengePolicy('skip');
    }
    if (scenario.document) {
      setActivity(`${model.modelName} · ${shownTitle} · reading the document`);
      documentSourceId = await indexScenarioDocument(scenario);
      if (documentSourceId === null) {
        result.error = 'the scenario document could not be read';
        result.verdict = 'fail';
        return;
      }
    }
    const sourcesForTurn = (index: number, turn: ScenarioTurn) =>
      turnSources(
        db,
        chatId,
        settings,
        documentSourceId,
        index === 0,
        turn.prompt
      );
    const documentNameFor = (index: number) =>
      index === 0 ? scenario.document?.name : undefined;
    await restoreFinishedTurns(db, chatId, model, result.turns);
    for (const [index, turn] of scenario.turns.entries()) {
      if (index < result.turns.length) continue;
      if (stopRequested) break;
      setActivity(
        `${model.modelName} · ${shownTitle} · turn ${index + 1} of ${scenario.turns.length}`
      );
      const keptId = await lastMessageId(db, chatId);
      digestBeforeLastTurn = await getChatDigest(db, chatId);
      const first = await observeTurn(
        db,
        chatId,
        settings,
        turn,
        scenario.turnTimeoutMs,
        await sourcesForTurn(index, turn),
        documentNameFor(index)
      );
      if (first.cutByStop) {
        lastTurnAnswered = false;
        break;
      }
      const attempts = [first.attempt];
      const firstVerdict = verdictOf(first.attempt.findings);
      let retriedVerdict: Verdict | null = null;
      if (firstVerdict === 'fail' && !stopRequested && !scenario.noRetry) {
        await deleteMessagesAfter(db, chatId, keptId);
        setActivity(
          `${model.modelName} · ${shownTitle} · retrying turn ${index + 1}`
        );
        setGenerationSeed(retrySeedOf(runSeed));
        const retry = await observeTurn(
          db,
          chatId,
          settings,
          turn,
          retryTimeoutMs(scenario),
          await sourcesForTurn(index, turn),
          documentNameFor(index)
        ).finally(() => setGenerationSeed(runSeed));
        if (retry.cutByStop) {
          lastTurnAnswered = false;
          break;
        }
        attempts.push(retry.attempt);
        retriedVerdict = verdictOf(retry.attempt.findings);
      }
      lastTurnAnswered = !!attempts.at(-1)?.final.trim();
      result.turns.push({
        index,
        prompt: turn.prompt,
        verdict: verdictAfterRetry(firstVerdict, retriedVerdict),
        attempts,
      });
      result.verdict = worstVerdict(result.turns.map((item) => item.verdict));
      await publish(run);
      if (lastTurnAnswered && !turn.greeting) {
        await waitForDigestUpdate(db, chatId, digestBeforeLastTurn);
      }
    }
  } catch (error) {
    result.error = String(error);
    result.verdict = 'fail';
  } finally {
    useWebSearchStore.getState().updateChallengePolicy(challengePolicyBefore);
    setWebSearchOverride(null);
    if (lastTurnAnswered) {
      await waitForDigestUpdate(db, chatId, digestBeforeLastTurn);
    }
    await useChatStore.getState().deleteChat(chatId);
    if (documentSourceId !== null)
      await removeScenarioDocument(documentSourceId);
  }
};

const sameModel = (result: ModelResult, model: Model): boolean =>
  result.modelId === model.id || result.modelName === model.modelName;

const takeUnfinishedResult = (
  run: BenchmarkRun,
  model: Model
): ModelResult | null => {
  const index = run.models.findIndex((item) => sameModel(item, model));
  if (index < 0) return null;
  return run.models.splice(index, 1)[0] ?? null;
};

const productionTemperatureOf = (model: Model): number =>
  getGenerationConfigForModel(model).temperature;

const withVariantSettings = async <T>(
  variant: Variant,
  work: () => Promise<T>
): Promise<T> => {
  const settings = useSettingsStore.getState();
  const memoryBefore = settings.conversationMemory;
  try {
    if (variant.memory) settings.setConversationMemory(variant.memory);
    if (variant.temperature !== undefined) {
      setGenerationTemperature(variant.temperature);
    }
    return await work();
  } finally {
    setGenerationTemperature();
    useSettingsStore.getState().setConversationMemory(memoryBefore);
  }
};

const planVariants = (model: Model) =>
  variantPlanFor(
    getDeviceMemoryGB(),
    modelContextCapacity(model.id),
    productionTemperatureOf(model)
  );

const runVariantPasses = async (
  db: SQLiteDatabase,
  run: BenchmarkRun,
  model: Model,
  result: ModelResult
): Promise<void> => {
  result.variantScenarios ??= [];
  result.variantPeakMemory ??= {};
  for (const { variant, scenarioIds } of planVariants(model)) {
    if (stopRequested) break;
    let peak = 0;
    const tracker = createMemoryTracker((bytes) => {
      if (bytes > peak) peak = bytes;
    });
    tracker.start();
    try {
      await withVariantSettings(variant, async () => {
        for (const scenarioId of scenarioIds) {
          if (stopRequested) break;
          const scenario = DEV_BENCHMARK_SCENARIOS.find(
            (item) => item.id === scenarioId
          );
          if (!scenario) continue;
          const known = result.variantScenarios!.find(
            (item) =>
              item.variant === variant.id && item.scenarioId === scenarioId
          );
          if (known && isScenarioDone(known)) continue;
          const scenarioResult: ScenarioResult = known ?? {
            scenarioId,
            title: scenario.title,
            variant: variant.id,
            verdict: 'pass',
            turns: [],
          };
          if (!known) result.variantScenarios!.push(scenarioResult);
          await runScenario(
            db,
            run,
            model,
            scenario,
            scenarioResult,
            variant.label
          );
          await publish(run);
        }
      });
    } finally {
      tracker.stop();
    }
    if (peak > 0) {
      result.variantPeakMemory[variant.id] = Math.max(
        result.variantPeakMemory[variant.id] ?? 0,
        peak
      );
    }
    await publish(run);
  }
};

const PERSISTED_PROMPT_CHARS = 400;
const SKIPPED_FOR_CONTEXT = 'longer than the context window of this model';

const persistedPrompt = (prompt: string): string =>
  prompt.length > PERSISTED_PROMPT_CHARS
    ? `${prompt.slice(0, PERSISTED_PROMPT_CHARS)}…`
    : prompt;

const promptBudgetFor = (model: Model): number =>
  getConversationTokenBudget(model, {
    thinking: false,
    deviceRamGB: getDeviceMemoryGB(),
    modelCapacityTokens: modelContextCapacity(model.id),
    memory: useSettingsStore.getState().conversationMemory,
  });

const runIsolatedScenario = async (
  db: SQLiteDatabase,
  run: BenchmarkRun,
  model: Model,
  scenario: Scenario,
  result: ScenarioResult
): Promise<void> => {
  const promptBudget = promptBudgetFor(model);
  for (const [index, turn] of scenario.turns.entries()) {
    if (index < result.turns.length) continue;
    if (stopRequested) break;
    const prompt = persistedPrompt(turn.prompt);
    if (
      turn.promptTokens !== undefined &&
      !needleFitsBudget(turn.promptTokens, promptBudget)
    ) {
      result.turns.push({
        index,
        prompt,
        verdict: 'pass',
        attempts: [],
        skipped: SKIPPED_FOR_CONTEXT,
      });
      continue;
    }
    setActivity(
      `${model.modelName} · ${scenario.title} · item ${index + 1} of ${scenario.turns.length}`
    );
    const chatId = await createChat(
      db,
      `${CHAT_TITLE_PREFIX}: ${scenario.title}`,
      model.id,
      model.systemPrompt
    );
    if (!chatId) {
      result.error = 'the benchmark chat could not be created';
      result.verdict = 'fail';
      return;
    }
    try {
      const settings = await getChatSettings(db, chatId);
      const observed = await observeTurn(
        db,
        chatId,
        settings,
        turn,
        scenario.turnTimeoutMs
      );
      if (observed.cutByStop) break;
      result.turns.push({
        index,
        prompt,
        verdict: verdictOf(observed.attempt.findings),
        attempts: [observed.attempt],
      });
      result.verdict = worstVerdict(result.turns.map((item) => item.verdict));
      await publish(run);
    } catch (error) {
      result.error = String(error);
      result.verdict = 'fail';
      return;
    } finally {
      await useChatStore.getState().deleteChat(chatId);
    }
  }
};

const SKIPPED_NO_SEARCH_MODEL = 'needs the search model';

const skipScenario = (scenario: Scenario, result: ScenarioResult): void => {
  result.turns = scenario.turns.map((turn, index) => ({
    index,
    prompt: persistedPrompt(turn.prompt),
    verdict: 'pass',
    attempts: [],
    skipped: SKIPPED_NO_SEARCH_MODEL,
  }));
};

const runStandardSuites = async (
  db: SQLiteDatabase,
  run: BenchmarkRun,
  model: Model,
  result: ModelResult
): Promise<void> => {
  result.standardScenarios ??= [];
  for (const scenario of standardScenariosFor(run.mode)) {
    if (stopRequested) break;
    const known = result.standardScenarios.find(
      (item) => item.scenarioId === scenario.id
    );
    if (known && isScenarioDone(known)) continue;
    const scenarioResult: ScenarioResult = known ?? {
      scenarioId: scenario.id,
      title: scenario.title,
      verdict: 'pass',
      turns: [],
    };
    if (!known) result.standardScenarios.push(scenarioResult);
    if (scenario.document && !documentTools) {
      skipScenario(scenario, scenarioResult);
    } else if (scenario.isolatedTurns) {
      await runIsolatedScenario(db, run, model, scenario, scenarioResult);
    } else {
      await runScenario(db, run, model, scenario, scenarioResult);
    }
    await publish(run);
  }
};

const stampModel = (result: ModelResult, label: string): void => {
  const stamp = stampTelemetry(label);
  if (stamp) result.telemetry = [...(result.telemetry ?? []), stamp];
};

const coolDownBeforeModel = async (result: ModelResult): Promise<void> => {
  stampModel(result, 'before cool-down');
  setActivity('Waiting for the phone to cool down');
  const outcome = await waitForCoolDown({ sleep });
  if (outcome === 'timeout') stampModel(result, 'cool-down timed out');
  else stampModel(result, 'before load');
};

const runExtendedMeasurements = async (
  run: BenchmarkRun,
  model: Model,
  result: ModelResult
): Promise<void> => {
  const llm = useLLMStore.getState();
  const context = {
    measure: (options?: BenchmarkOptions) => llm.runBenchmark(options),
    isStopped: () => stopRequested,
    setActivity: (text: string) => setActivity(`${model.modelName} · ${text}`),
    fitsContext: (tokens: number) =>
      needleFitsBudget(tokens, promptBudgetFor(model)),
    deviceKey: run.deviceKey ?? deviceKeyOf(run.device, run.simulator === true),
    catalogId: catalogIdOf(model.modelName),
  };
  if (!result.speedProtocol) {
    result.speedProtocol = await runSpeedProtocol(context);
    const repeats = result.speedProtocol.ladder[0]?.decodeTokPerS?.samples;
    if (result.speed && repeats?.length) {
      result.speed = { ...result.speed, tokPerSRepeats: repeats };
    }
    await publish(run);
  }
  const sustainedModels = REFERENCE_MODEL_IDS.slice(0, SUSTAINED_MODEL_COUNT);
  if (
    !result.sustained &&
    !stopRequested &&
    sustainedModels.includes(context.catalogId)
  ) {
    result.sustained = await runSustainedDecode(context);
    await publish(run);
  }
};

const benchmarkModel = async (
  db: SQLiteDatabase,
  run: BenchmarkRun,
  model: Model
): Promise<void> => {
  const result = takeUnfinishedResult(run, model) ?? newModelResult(model);
  run.models.push(result);
  setQueueState(model, 'testing');
  setActivity(`Loading ${model.modelName}`);
  await publish(run);

  if (runsExtended(run.mode)) await coolDownBeforeModel(result);
  await unloadLLMWhenIdle();
  const memoryBeforeLoad = getMemoryFootprintBytes();
  const loadStartedAt = performance.now();
  await useLLMStore.getState().loadModel(model, true);
  const loadMs = elapsedSince(loadStartedAt);
  const llm = useLLMStore.getState();
  if (llm.model?.id !== model.id || llm.isLoading) {
    result.loadError = 'the model did not load';
    result.verdict = 'fail';
    setQueueState(model, 'tested');
    await publish(run);
    return;
  }
  result.loadMs ??= loadMs;
  if (runsExtended(run.mode)) {
    result.memoryLedger ??= {
      beforeLoadBytes: memoryBeforeLoad,
      afterLoadBytes: getMemoryFootprintBytes(),
      minAvailableBytes: null,
    };
    stampModel(result, 'after load');
  }
  if (!runsBaseSet(run.mode)) result.baseSkipped = true;
  if (runsStandardSuites(run.mode)) {
    result.standardTurnsPlanned ??= standardTurnsFor(run.mode);
  }
  if (runsVariants(run.mode)) {
    result.variantTurnsPlanned ??= variantTurnCount(planVariants(model));
  }

  if (result.speed === undefined) {
    setActivity(`${model.modelName} · speed test`);
    const speed = await llm.runBenchmark();
    result.speed = speed
      ? {
          tokPerS: speed.tokensPerSecond,
          ttftMs: speed.timeToFirstToken,
          peakMemoryBytes: speed.peakMemory,
        }
      : null;
    await publish(run);
  }

  if (runsExtended(run.mode) && !stopRequested) {
    await runExtendedMeasurements(run, model, result);
  }

  for (const scenario of runsBaseSet(run.mode) ? DEV_BENCHMARK_SCENARIOS : []) {
    if (stopRequested) break;
    const known = result.scenarios.find(
      (item) => item.scenarioId === scenario.id
    );
    if (known && isScenarioDone(known)) continue;
    const scenarioResult: ScenarioResult = known ?? {
      scenarioId: scenario.id,
      title: scenario.title,
      verdict: 'pass',
      turns: [],
    };
    if (!known) result.scenarios.push(scenarioResult);
    await runScenario(db, run, model, scenario, scenarioResult);
    result.verdict = worstVerdict(result.scenarios.map((item) => item.verdict));
    await publish(run);
  }
  if (runsStandardSuites(run.mode) && !stopRequested) {
    await runStandardSuites(db, run, model, result);
  }
  if (runsVariants(run.mode) && !stopRequested) {
    await runVariantPasses(db, run, model, result);
  }
  if (runsExtended(run.mode)) {
    stampModel(result, 'model end');
    result.memoryLedger = {
      ...(result.memoryLedger ?? {
        beforeLoadBytes: null,
        afterLoadBytes: null,
      }),
      minAvailableBytes: lowestAvailableMemory(result.telemetry ?? []),
    };
  }
  setQueueState(model, 'tested');
};

const modelsToBenchmark = (mode: BenchmarkMode, quickModel?: Model): Model[] =>
  mode === 'quick' && quickModel
    ? [quickModel]
    : modelsForMode(mode, benchmarkableModels(useModelStore.getState().models));

export const withPrefixedFirst = (
  models: Model[],
  prefix?: string
): Model[] => {
  if (!prefix) return models;
  const wanted = prefix.toLowerCase();
  const matches = (model: Model) =>
    model.modelName.toLowerCase().startsWith(wanted);
  return [...models.filter(matches), ...models.filter((m) => !matches(m))];
};

const benchmarkReverb = async (run: BenchmarkRun): Promise<void> => {
  const chatModel = useLLMStore.getState().model?.modelName ?? null;
  run.reverb = startingReverbResult(chatModel);
  setActivity(
    chatModel ? `Read aloud · with ${chatModel} loaded` : 'Read aloud'
  );
  await publish(run);
  await settleModel(DIGEST_SETTLE_TIMEOUT_MS);
  run.reverb = await runReverbPhase(chatModel);
  await publish(run);
};

const restoreUserState = async (
  model: Model | null,
  chatId: number | null
): Promise<void> => {
  const llm = useLLMStore.getState();
  if (model && llm.model?.id !== model.id) await llm.loadModel(model);
  await llm.setActiveChatId(chatId);
};

export const stopDevBenchmark = (): void => {
  if (useDevBenchmarkStore.getState().status !== 'running') return;
  stopRequested = true;
  useDevBenchmarkStore.setState({ status: 'stopping', activity: 'Stopping…' });
  useLLMStore.getState().interrupt();
  wakeModelQueue?.();
  wakeModelQueue = null;
};

export const discardPausedRun = async (): Promise<void> => {
  const { status, reportPath } = useDevBenchmarkStore.getState();
  if (status === 'running' || status === 'stopping') return;
  if (reportPath) {
    try {
      await unlink(reportPath);
    } catch (error) {
      console.warn(`Dev benchmark report not deleted ${String(error)}`);
    }
  }
  useDevBenchmarkStore.setState({
    run: null,
    reportPath: null,
    resumable: null,
    regressions: [],
    recordBreaks: null,
    queue: [],
    activity: '',
  });
};

const startingRun = (
  mode: BenchmarkMode,
  resume: SavedReport | undefined,
  webSource: WebSource
): BenchmarkRun => {
  if (!resume) {
    const device = describeDevice();
    const simulator = DeviceInfo.isEmulatorSync();
    return {
      schemaVersion: REPORT_SCHEMA_VERSION,
      scoreVersion: SCORE_VERSION,
      scenarioSetVersion: SCENARIO_SET_VERSION,
      suiteHash: suiteHashFor(mode),
      deviceKey: deviceKeyOf(device, simulator),
      webSource,
      ...(runsStandardSuites(mode) ? { suites: suiteStampsFor(mode) } : {}),
      startedAt: new Date().toISOString(),
      status: 'running',
      appVersion: DeviceInfo.getVersion(),
      build: DeviceInfo.getBuildNumber(),
      mode,
      device,
      simulator,
      models: [],
    };
  }
  const resumed = snapshotOf(resume.run);
  delete resumed.finishedAt;
  resumed.status = 'running';
  resumed.schemaVersion = REPORT_SCHEMA_VERSION;
  resumed.models = resumed.models.filter(
    (model) => isModelTested(model) || hasFinishedTurns(model)
  );
  return resumed;
};

export const plannedModelCount = (run: BenchmarkRun): number => {
  if (run.plannedModels) return run.plannedModels;
  const waiting = modelsForMode(
    run.mode,
    benchmarkableModels(useModelStore.getState().models)
  ).filter((model) => !run.models.some((result) => sameModel(result, model)));
  return run.models.length + waiting.length;
};

const withPlannedModels = (run: BenchmarkRun): BenchmarkRun => ({
  ...run,
  plannedModels: plannedModelCount(run),
});

const latestReport = (reports: SavedReport[]): SavedReport | undefined =>
  [...reports].sort((a, b) =>
    b.run.startedAt.localeCompare(a.run.startedAt)
  )[0];

export const refreshResumableReport = async (): Promise<void> => {
  const reports = await closeAbandonedReports();
  const resumable = resumableReport(
    reports,
    DeviceInfo.getUniqueIdSync(),
    DeviceInfo.getBuildNumber()
  );
  const records = await loadRecordBook();
  const current = useDevBenchmarkStore.getState();
  const shown = resumable ?? latestReport(reports);
  useDevBenchmarkStore.setState({
    resumable,
    records,
    history: reports.map((report) => report.run),
    ...(shown && !current.run
      ? { run: withPlannedModels(shown.run), reportPath: shown.path }
      : {}),
  });
};

const settleRecords = async (run: BenchmarkRun): Promise<void> => {
  try {
    const stored = await loadRecordBook();
    const settled = applyRunToRecords(stored, run);
    if (!settled.records) return;
    run.records = settled.records;
    await saveRecordBook(settled.book);
    useDevBenchmarkStore.setState({
      records: settled.book,
      recordBreaks: settled.breaks,
    });
  } catch (error) {
    console.warn(`Dev benchmark records not saved ${String(error)}`);
  }
};

export const runDevBenchmark = async ({
  db,
  mode,
  quickModel,
  resume,
  prepareEmbeddingModel,
  seed = DEV_BENCHMARK_SEED,
  first,
  webSource = 'fixture',
  vectorStore,
  embeddings = null,
}: {
  db: SQLiteDatabase;
  mode: BenchmarkMode;
  quickModel?: Model;
  resume?: SavedReport;
  prepareEmbeddingModel?: () => Promise<boolean>;
  seed?: number;
  first?: string;
  webSource?: WebSource;
  vectorStore?: OPSQLiteVectorStore | null;
  embeddings?: LFMEmbeddings | null;
}): Promise<void> => {
  if (useDevBenchmarkStore.getState().status === 'running') return;
  stopRequested = false;

  const run = startingRun(resume ? resume.run.mode : mode, resume, webSource);
  const candidates = withPrefixedFirst(
    modelsToBenchmark(run.mode, quickModel),
    first
  ).filter(
    (model) =>
      !run.models.some(
        (result) => isModelTested(result) && sameModel(result, model)
      )
  );
  run.plannedModels =
    run.models.filter(isModelTested).length + candidates.length;
  useDevBenchmarkStore.setState({
    status: 'running',
    activity: 'Preparing',
    run,
    regressions: [],
    reportPath: resume?.path ?? null,
    resumable: null,
    recordBreaks: null,
    queue: candidates.map((model) => ({
      modelId: model.id,
      modelName: model.modelName,
      state: model.isDownloaded ? 'ready' : 'waiting',
    })),
  });

  const userModel = useLLMStore.getState().model;
  const userChatId = useLLMStore.getState().activeChatId;
  const userMemory = useSettingsStore.getState().conversationMemory;
  await activateKeepAwakeAsync(KEEP_AWAKE_TAG);
  runSeed = resume?.run.seed ?? seed;
  documentTools = vectorStore ? { vectorStore, embeddings } : null;
  setGenerationSeed(runSeed);
  run.seed = runSeed;
  try {
    if (fixesConversationMemory(run.mode)) {
      useSettingsStore.getState().setConversationMemory(WIDE_BASE_MEMORY);
    }
    setActivity('Preparing the search model');
    run.embeddingModel = (await prepareEmbeddingModel?.())
      ? 'ready'
      : 'unavailable';
    await publish(run);
    const previousRuns = (await closeAbandonedReports()).map(
      (report) => report.run
    );
    useDevBenchmarkStore.setState({ history: previousRuns });
    const queue = createModelQueue(
      candidates.filter((model) => model.isDownloaded)
    );
    const downloads = downloadMissingModels(
      run,
      candidates.filter((model) => !model.isDownloaded),
      queue
    );
    for (
      let model = await queue.next();
      model !== null;
      model = await queue.next()
    ) {
      await benchmarkModel(db, run, model);
    }
    if (!stopRequested) await downloads;
    if (runsReadAloud(run.mode) && !stopRequested && !run.reverb) {
      await benchmarkReverb(run);
    }
    closeRun(run, stopRequested ? 'stopped' : 'finished');
    scoreRun(run);
    await settleRecords(run);
    await publish(run);
    useDevBenchmarkStore.setState({
      regressions: compareWithPreviousRuns(run, previousRuns),
    });
  } catch (error) {
    console.error('Dev benchmark failed', error);
    closeRun(run, 'interrupted');
    await publish(run);
  } finally {
    setGenerationSeed();
    setGenerationTemperature();
    useSettingsStore.getState().setConversationMemory(userMemory);
    deactivateKeepAwake(KEEP_AWAKE_TAG);
    setActivity('Restoring your model');
    await restoreUserState(userModel, userChatId).catch((error) =>
      console.warn(`Dev benchmark could not restore state ${String(error)}`)
    );
    useDevBenchmarkStore.setState({ status: 'finished', activity: '' });
  }
};
