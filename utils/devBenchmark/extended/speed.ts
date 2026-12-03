import { estimatePromptTokens } from '../../../constants/context-window';
import { FILLER_SENTENCES } from '../standard/needle';
import type {
  GoldenStatus,
  LadderStep,
  StatSummary,
  SustainedResult,
  SustainedWindow,
} from './speedTypes';

export const SPEED_WARMUPS = 1;
export const SPEED_REPEATS = 3;
export const SPEED_OUTPUT_TOKENS = 64;
export const SPEED_LADDER_TOKENS = [128, 512, 1024, 2048] as const;
export const GOLDEN_TOKENS = 16;
export const GOLDEN_PROMPT =
  'Count from one to twelve in English words, separated by commas, and write nothing else.';
export const SUSTAINED_SECONDS = 180;
export const SUSTAINED_WINDOW_SECONDS = 20;
export const SUSTAINED_CALL_TOKENS = 128;
export const SUSTAINED_MODEL_COUNT = 2;

const MS_PER_SECOND = 1000;
const MIN_COMMON_GOLDEN_CHARS = 8;
const LADDER_SUFFIX = '\n\nContinue the story in the same style.';

export const summarize = (samples: number[]): StatSummary | null => {
  const sorted = samples.filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return {
    median:
      sorted.length % 2
        ? sorted[middle]!
        : (sorted[middle - 1]! + sorted[middle]!) / 2,
    min: sorted[0]!,
    max: sorted.at(-1)!,
    samples,
  };
};

export const prefillRate = (
  promptTokens: number,
  ttftMs: number
): number | null =>
  promptTokens > 0 && ttftMs > 0
    ? promptTokens / (ttftMs / MS_PER_SECOND)
    : null;

export const ladderPrompt = (targetTokens: number): string => {
  const sentences: string[] = [];
  let at = 0;
  while (
    estimatePromptTokens(sentences.join(' ') + LADDER_SUFFIX) < targetTokens
  ) {
    sentences.push(FILLER_SENTENCES[at % FILLER_SENTENCES.length]!);
    at += 1;
  }
  return sentences.join(' ') + LADDER_SUFFIX;
};

export const ladderStepsFor = (
  fits: (promptTokens: number) => boolean
): Array<{ requestedTokens: number; skipped?: string }> =>
  SPEED_LADDER_TOKENS.map((requestedTokens) =>
    fits(requestedTokens)
      ? { requestedTokens }
      : { requestedTokens, skipped: 'longer than the context window' }
  );

export const emptyLadderStep = (
  requestedTokens: number,
  skipped: string
): LadderStep => ({
  requestedTokens,
  promptTokens: null,
  prefillTokPerS: null,
  decodeTokPerS: null,
  ttftMs: null,
  skipped,
});

export const goldenStatusOf = (
  stored: string | null,
  observed: string | null
): GoldenStatus => {
  if (observed === null || observed.trim().length === 0) return 'unavailable';
  if (stored === null) return 'captured';
  const a = stored.trim();
  const b = observed.trim();
  const shorter = Math.min(a.length, b.length);
  if (shorter < MIN_COMMON_GOLDEN_CHARS)
    return a === b ? 'matched' : 'mismatch';
  return a.startsWith(b) || b.startsWith(a) ? 'matched' : 'mismatch';
};

export const excludesSpeed = (status: GoldenStatus): boolean =>
  status === 'mismatch';

export interface GenerationSample {
  endedAtMs: number;
  tokens: number;
  durationMs: number;
}

export const sustainedWindows = (
  samples: GenerationSample[],
  startedAtMs: number,
  windowSeconds: number
): SustainedWindow[] => {
  const buckets = new Map<number, { tokens: number; ms: number }>();
  for (const sample of samples) {
    const index = Math.floor(
      (sample.endedAtMs - startedAtMs) / (windowSeconds * MS_PER_SECOND)
    );
    const bucket = buckets.get(index) ?? { tokens: 0, ms: 0 };
    bucket.tokens += sample.tokens;
    bucket.ms += sample.durationMs;
    buckets.set(index, bucket);
  }
  return [...buckets]
    .sort(([a], [b]) => a - b)
    .filter(([, bucket]) => bucket.ms > 0)
    .map(([index, bucket]) => ({
      startSeconds: index * windowSeconds,
      tokPerS: bucket.tokens / (bucket.ms / MS_PER_SECOND),
    }));
};

export const lastOverFirst = (windows: SustainedWindow[]): number | null => {
  if (windows.length < 2) return null;
  const first = windows[0]!.tokPerS;
  return first > 0 ? windows.at(-1)!.tokPerS / first : null;
};

export const sustainedResult = (
  samples: GenerationSample[],
  startedAtMs: number,
  endedAtMs: number
): Pick<
  SustainedResult,
  'windowSeconds' | 'durationSeconds' | 'windows' | 'lastOverFirst'
> => {
  const windows = sustainedWindows(
    samples,
    startedAtMs,
    SUSTAINED_WINDOW_SECONDS
  );
  return {
    windowSeconds: SUSTAINED_WINDOW_SECONDS,
    durationSeconds: Math.round((endedAtMs - startedAtMs) / MS_PER_SECOND),
    windows,
    lastOverFirst: lastOverFirst(windows),
  };
};
