import type { AnswerRetry } from '../answerTrace';
import type { RunRecords } from './records';
import type { GateScore } from './score';
import type { SuiteStamp } from './standard/stamps';
import type { TelemetryStamp } from './deviceTelemetry';
import type { Rule } from './extended/rules';
import type {
  MemoryLedger,
  SpeedProtocolResult,
  SustainedResult,
} from './extended/speedTypes';
import type { StandardExpectation, StandardSuiteId } from './standard/types';

export type Verdict = 'pass' | 'warn' | 'fail';

export type FindingSeverity = Exclude<Verdict, 'pass'>;

export type CheckId =
  | 'no-answer'
  | 'turn-timeout'
  | 'loop-guard-cut'
  | 'loop'
  | 'wrong-language'
  | 'greeting-language'
  | 'question-echo'
  | 'special-tokens'
  | 'thinking-leak'
  | 'blank-line'
  | 'cut-off'
  | 'list-short'
  | 'table-missing'
  | 'instruction-echo'
  | 'guard-retry'
  | 'unreal-speed'
  | 'foreign-script'
  | 'wrong-fact'
  | 'count-broken'
  | 'content-missing'
  | 'topic-carryover'
  | 'wrong-answer'
  | 'instruction-broken';

export interface CheckFinding {
  check: CheckId;
  severity: FindingSeverity;
  expected: string;
  actual: string;
}

export interface ContentExpectation {
  anyOf?: string[];
  minNovelWords?: number;
  scriptListItems?: { script: string; count: number };
}

export interface ScenarioTurn {
  id: string;
  version?: number;
  smoke?: boolean;
  prompt: string;
  language: string;
  greeting?: boolean;
  expectListItems?: number;
  expectTable?: boolean;
  expectContent?: ContentExpectation;
  expectAnyOf?: string[];
  expectCountTo?: number;
  expectTopics?: string[];
  forbidTopics?: string[];
  standard?: StandardExpectation;
  extended?: ExtendedExpectation;
  promptTokens?: number;
}

export interface ExtendedExpectation {
  suite: string;
  item: string;
  rules: Rule[];
}

export interface ScenarioDocument {
  name: string;
  text: string;
}

export interface Scenario {
  id: string;
  version: number;
  title: string;
  turnTimeoutMs: number;
  turns: ScenarioTurn[];
  document?: ScenarioDocument;
  web?: boolean;
  suite?: StandardSuiteId;
  isolatedTurns?: boolean;
  noRetry?: boolean;
}

export interface TurnTimings {
  ttftMs: number | null;
  tokPerS: number | null;
  turnMs: number;
}

export interface TurnAttempt {
  raw: string;
  tidied: string;
  final: string;
  traceFinal?: string;
  retries: AnswerRetry[];
  generationError: string | null;
  timings: TurnTimings;
  systemChars: number;
  promptMessages: number;
  findings: CheckFinding[];
  canned?: boolean;
}

export interface TurnObservation extends Omit<
  TurnAttempt,
  'findings' | 'systemChars' | 'promptMessages'
> {
  turn: ScenarioTurn;
  turnTimeoutMs: number;
}

export interface TurnResult {
  index: number;
  prompt: string;
  verdict: Verdict;
  attempts: TurnAttempt[];
  skipped?: string;
}

export interface ScenarioResult {
  scenarioId: string;
  title: string;
  variant?: string;
  verdict: Verdict;
  turns: TurnResult[];
  error?: string;
}

export interface SpeedReading {
  tokPerS: number;
  ttftMs: number;
  peakMemoryBytes: number;
  tokPerSRepeats?: number[];
}

export interface ModelResult {
  modelId: number;
  catalogId?: string;
  modelName: string;
  modelSizeGB: number | null;
  verdict: Verdict;
  skippedReason?: string;
  loadMs?: number;
  loadError?: string;
  speed?: SpeedReading | null;
  scenarios: ScenarioResult[];
  variantTurnsPlanned?: number;
  variantScenarios?: ScenarioResult[];
  variantPeakMemory?: Record<string, number>;
  baseSkipped?: boolean;
  standardTurnsPlanned?: number;
  standardScenarios?: ScenarioResult[];
  speedProtocol?: SpeedProtocolResult;
  sustained?: SustainedResult;
  memoryLedger?: MemoryLedger;
  telemetry?: TelemetryStamp[];
}

export type ReverbPhaseStatus = 'running' | 'ok' | 'error' | 'skipped';

export interface ReverbTextResult {
  id: string;
  language: string;
  voice: string;
  characters: number;
  chunks: number;
  timeToFirstAudioMs: number | null;
  synthesisMs: number | null;
  audioSeconds: number | null;
  realTimeFactor: number | null;
  error?: string;
}

export interface ReverbAggregate {
  synthesisMs: number;
  audioSeconds: number;
  realTimeFactor: number | null;
  medianRealTimeFactor: number | null;
  medianTimeToFirstAudioMs: number | null;
}

export interface ReverbResult {
  status: ReverbPhaseStatus;
  skippedReason?: string;
  error?: string;
  chatModel: string | null;
  quality: string;
  speed: number;
  memoryMetric: string | null;
  modelLoadMs?: number;
  memoryBeforeBytes?: number | null;
  peakMemoryBytes?: number | null;
  texts: ReverbTextResult[];
  aggregate?: ReverbAggregate;
}

export interface DeviceSummary {
  id: string;
  name: string;
  hardwareModel?: string;
  platform: string;
  osVersion: string;
  ramGB: number;
}

export type BenchmarkMode =
  'quick' | 'full' | 'wide' | 'standard' | 'release' | 'extended';

export type RunStatus = 'running' | 'finished' | 'stopped' | 'interrupted';

export type EmbeddingModelReadiness = 'ready' | 'unavailable';

export const REPORT_SCHEMA_VERSION = 3;

export type WebSource = 'fixture' | 'live';

export interface BenchmarkRun {
  schemaVersion?: number;
  scoreVersion?: number;
  scenarioSetVersion?: number;
  suiteHash?: string;
  deviceKey?: string;
  webSource?: WebSource;
  suites?: SuiteStamp[];
  startedAt: string;
  finishedAt?: string;
  status?: RunStatus;
  appVersion: string;
  build: string;
  mode: BenchmarkMode;
  device: DeviceSummary;
  simulator?: boolean;
  plannedModels?: number;
  seed?: number;
  embeddingModel?: EmbeddingModelReadiness;
  models: ModelResult[];
  reverb?: ReverbResult;
  score?: GateScore;
  extendedScore?: number | null;
  records?: RunRecords;
}
