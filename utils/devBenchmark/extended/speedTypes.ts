import type { TelemetryStamp } from '../deviceTelemetry';

export interface StatSummary {
  median: number;
  min: number;
  max: number;
  samples: number[];
}

export interface LadderStep {
  requestedTokens: number;
  promptTokens: number | null;
  prefillTokPerS: StatSummary | null;
  decodeTokPerS: StatSummary | null;
  ttftMs: StatSummary | null;
  skipped?: string;
}

export type GoldenStatus = 'captured' | 'matched' | 'mismatch' | 'unavailable';

export interface SpeedProtocolResult {
  warmups: number;
  repeats: number;
  outputTokens: number;
  ladder: LadderStep[];
  golden: {
    status: GoldenStatus;
    prefix: string | null;
    observed: string | null;
  };
  excludedFromScore: boolean;
  telemetryBefore: TelemetryStamp | null;
  telemetryAfter: TelemetryStamp | null;
}

export interface SustainedWindow {
  startSeconds: number;
  tokPerS: number;
}

export interface SustainedResult {
  windowSeconds: number;
  durationSeconds: number;
  windows: SustainedWindow[];
  lastOverFirst: number | null;
  telemetryBefore: TelemetryStamp | null;
  telemetryAfter: TelemetryStamp | null;
}

export interface MemoryLedger {
  beforeLoadBytes: number | null;
  afterLoadBytes: number | null;
  minAvailableBytes: number | null;
  stampedAt?: string[];
}
