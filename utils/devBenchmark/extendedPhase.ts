import { BENCHMARK_PROMPT } from '../../constants/default-benchmark';
import type {
  BenchmarkOptions,
  BenchmarkRunNumbers,
} from '../../store/llmStore';
import { stampTelemetry } from './deviceTelemetry';
import { loadGolden, saveGolden } from './goldenStorage';
import {
  excludesSpeed,
  emptyLadderStep,
  GOLDEN_PROMPT,
  GOLDEN_TOKENS,
  goldenStatusOf,
  ladderPrompt,
  ladderStepsFor,
  prefillRate,
  SPEED_OUTPUT_TOKENS,
  SPEED_REPEATS,
  SPEED_WARMUPS,
  summarize,
  sustainedResult,
  SUSTAINED_CALL_TOKENS,
  SUSTAINED_SECONDS,
  type GenerationSample,
} from './extended/speed';
import type {
  LadderStep,
  SpeedProtocolResult,
  SustainedResult,
} from './extended/speedTypes';

export type MeasureOnce = (
  options?: BenchmarkOptions
) => Promise<BenchmarkRunNumbers | undefined>;

export interface ExtendedPhaseContext {
  measure: MeasureOnce;
  isStopped: () => boolean;
  setActivity: (text: string) => void;
  fitsContext: (promptTokens: number) => boolean;
  deviceKey: string;
  catalogId: string;
  now?: () => number;
}

const ladderStepOf = async (
  context: ExtendedPhaseContext,
  requestedTokens: number
): Promise<LadderStep> => {
  const prompt = ladderPrompt(requestedTokens);
  const options = { prompt, tokenTarget: SPEED_OUTPUT_TOKENS };
  for (let warm = 0; warm < SPEED_WARMUPS; warm++) {
    if (context.isStopped()) break;
    await context.measure(options);
  }
  const prefill: number[] = [];
  const decode: number[] = [];
  const ttft: number[] = [];
  let promptTokens: number | null = null;
  for (let repeat = 0; repeat < SPEED_REPEATS; repeat++) {
    if (context.isStopped()) break;
    const reading = await context.measure(options);
    if (!reading) continue;
    promptTokens = reading.promptTokens ?? promptTokens;
    decode.push(reading.tokensPerSecond);
    ttft.push(reading.timeToFirstToken);
    const rate = prefillRate(
      reading.promptTokens ?? 0,
      reading.timeToFirstToken
    );
    if (rate !== null) prefill.push(rate);
  }
  return {
    requestedTokens,
    promptTokens,
    prefillTokPerS: summarize(prefill),
    decodeTokPerS: summarize(decode),
    ttftMs: summarize(ttft),
  };
};

const goldenOf = async (
  context: ExtendedPhaseContext
): Promise<SpeedProtocolResult['golden']> => {
  const reading = await context.measure({
    prompt: GOLDEN_PROMPT,
    tokenTarget: GOLDEN_TOKENS,
  });
  const observed = reading?.text?.trim() ?? null;
  const stored = await loadGolden(context.deviceKey, context.catalogId);
  const status = goldenStatusOf(stored, observed);
  if (status === 'captured' && observed) {
    await saveGolden(context.deviceKey, context.catalogId, observed);
  }
  return { status, prefix: stored ?? observed, observed };
};

export const runSpeedProtocol = async (
  context: ExtendedPhaseContext
): Promise<SpeedProtocolResult> => {
  const telemetryBefore = stampTelemetry('speed protocol start');
  context.setActivity('Speed protocol · accuracy gate');
  const golden = await goldenOf(context);
  const ladder: LadderStep[] = [];
  for (const step of ladderStepsFor(context.fitsContext)) {
    if (context.isStopped()) break;
    if (step.skipped) {
      ladder.push(emptyLadderStep(step.requestedTokens, step.skipped));
      continue;
    }
    context.setActivity(`Speed protocol · ${step.requestedTokens} tokens in`);
    ladder.push(await ladderStepOf(context, step.requestedTokens));
  }
  return {
    warmups: SPEED_WARMUPS,
    repeats: SPEED_REPEATS,
    outputTokens: SPEED_OUTPUT_TOKENS,
    ladder,
    golden,
    excludedFromScore: excludesSpeed(golden.status),
    telemetryBefore,
    telemetryAfter: stampTelemetry('speed protocol end'),
  };
};

export const runSustainedDecode = async (
  context: ExtendedPhaseContext
): Promise<SustainedResult> => {
  const now = context.now ?? (() => performance.now());
  const telemetryBefore = stampTelemetry('sustained start');
  const samples: GenerationSample[] = [];
  const startedAt = now();
  while (now() - startedAt < SUSTAINED_SECONDS * 1000 && !context.isStopped()) {
    context.setActivity(
      `Sustained decode · ${Math.round((now() - startedAt) / 1000)} of ${SUSTAINED_SECONDS} s`
    );
    const callStartedAt = now();
    const reading = await context.measure({
      prompt: BENCHMARK_PROMPT,
      tokenTarget: SUSTAINED_CALL_TOKENS,
    });
    if (!reading) break;
    samples.push({
      endedAtMs: now(),
      tokens: reading.tokensGenerated,
      durationMs: now() - callStartedAt,
    });
  }
  return {
    ...sustainedResult(samples, startedAt, now()),
    telemetryBefore,
    telemetryAfter: stampTelemetry('sustained end'),
  };
};
