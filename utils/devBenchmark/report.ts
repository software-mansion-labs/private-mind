import {
  mkdir,
  readDir,
  readFile,
  writeFile,
} from '@dr.pogodin/react-native-fs';
import { traceDirectory } from '../traceFile';
import {
  isCannedAnswer,
  loopGuardCutAnswer,
  specialTokensIn,
  worstVerdict,
} from './checks';
import { categoryScores } from './categories';
import { runDeviceKey } from './deviceKey';
import { formatDelta } from './delta';
import type { RunComparison } from './history';
import type { RecordBook } from './records';
import { findScenario } from './modePlan';
import { DEV_BENCHMARK_SCENARIOS } from './scenarios';
import type {
  BenchmarkRun,
  CheckId,
  FindingSeverity,
  ModelResult,
  ReverbResult,
  RunStatus,
  ScenarioResult,
  TurnAttempt,
  TurnResult,
  Verdict,
} from './types';

export const REPORT_DIRECTORY = 'dev-benchmark';

export interface FailedTurnRecord {
  build: string;
  device: string;
  model: string;
  scenario: string;
  turn: number;
  check: CheckId;
  severity: FindingSeverity;
  expected: string;
  actual: string;
  alsoFound: CheckId[];
  question: string;
  raw: string;
  tidied: string;
  final: string;
  traceFinal?: string;
  retries: TurnAttempt['retries'];
  guards: { loopCut: boolean; specialTokens: string[] };
  prompt: { systemChars: number; historyTurns: number; lastUser: string };
  timings: TurnAttempt['timings'];
  retriedOnce: boolean;
  passedOnRetry: boolean;
  canned: boolean;
}

export interface ModelIssue {
  model: string;
  severity: FindingSeverity;
  summary: string;
}

export type RegressionMetric =
  'loadMs' | 'ttftMs' | 'tokPerS' | 'turnMs' | 'peakMemoryBytes';

export interface Regression {
  model: string;
  where: string;
  metric: RegressionMetric;
  previous: number;
  current: number;
  change: number;
}

export const REGRESSION_THRESHOLDS: Record<RegressionMetric, number> = {
  loadMs: 0.3,
  ttftMs: 0.3,
  tokPerS: -0.2,
  turnMs: 0.3,
  peakMemoryBytes: 0.15,
};

const SYSTEM_AND_CURRENT_MESSAGES = 2;

export const TURNS_PER_MODEL = DEV_BENCHMARK_SCENARIOS.reduce(
  (total, scenario) => total + scenario.turns.length,
  0
);

export const runStatusOf = (run: BenchmarkRun): RunStatus =>
  run.status ?? (run.finishedAt ? 'finished' : 'interrupted');

export const isScenarioDone = (result: ScenarioResult): boolean => {
  if (result.error) return true;
  const definition = findScenario(result.scenarioId);
  return !definition || result.turns.length >= definition.turns.length;
};

export const variantTurnsFinished = (model: ModelResult): number =>
  (model.variantScenarios ?? []).reduce(
    (total, scenario) => total + scenario.turns.length,
    0
  );

const variantsFinished = (model: ModelResult): boolean =>
  model.variantTurnsPlanned === undefined ||
  variantTurnsFinished(model) >= model.variantTurnsPlanned;

export const standardTurnsFinished = (model: ModelResult): number =>
  (model.standardScenarios ?? []).reduce(
    (total, scenario) => total + scenario.turns.length,
    0
  );

const standardFinished = (model: ModelResult): boolean =>
  model.standardTurnsPlanned === undefined ||
  standardTurnsFinished(model) >= model.standardTurnsPlanned;

export const isBaseTested = (model: ModelResult): boolean =>
  !!model.baseSkipped ||
  (model.scenarios.length >= DEV_BENCHMARK_SCENARIOS.length &&
    model.scenarios.every(isScenarioDone));

export const isModelTested = (model: ModelResult): boolean =>
  !model.skippedReason &&
  (!!model.loadError ||
    (isBaseTested(model) &&
      standardFinished(model) &&
      variantsFinished(model)));

export const hasFinishedTurns = (model: ModelResult): boolean =>
  !model.skippedReason &&
  !model.loadError &&
  (model.scenarios.some((scenario) => scenario.turns.length > 0) ||
    standardTurnsFinished(model) > 0);

const turnsDone = (model: ModelResult): number =>
  model.scenarios.reduce(
    (total, scenario) => total + scenario.turns.length,
    0
  ) + standardTurnsFinished(model);

const turnsPlanned = (model: ModelResult): number =>
  (model.baseSkipped ? 0 : TURNS_PER_MODEL) +
  (model.standardTurnsPlanned ?? 0) +
  (model.variantTurnsPlanned ?? 0);

const REVERB_INTERRUPTED_MESSAGE =
  'the app stopped during the Reverb phase, most likely killed for memory';

export const closeRun = (
  run: BenchmarkRun,
  status: Exclude<RunStatus, 'running'>
): void => {
  run.status = status;
  if (run.reverb?.status === 'running') {
    run.reverb = {
      ...run.reverb,
      status: 'error',
      error: REVERB_INTERRUPTED_MESSAGE,
    };
  }
  if (status === 'finished') {
    run.finishedAt = new Date().toISOString();
    return;
  }
  delete run.finishedAt;
  for (const model of run.models) {
    if (!model.skippedReason && !isModelTested(model)) {
      model.verdict = worstVerdict([model.verdict, 'warn']);
    }
  }
};

const isUnfinishedVerdict = (verdict: Verdict): verdict is FindingSeverity =>
  verdict !== 'pass';

const failedTurnRecord = (
  run: BenchmarkRun,
  model: ModelResult,
  scenario: ScenarioResult,
  turn: TurnResult,
  severity: FindingSeverity
): FailedTurnRecord | null => {
  const [attempt, retry] = turn.attempts;
  const [headline, ...others] = attempt?.findings ?? [];
  if (!attempt || !headline) return null;
  return {
    build: `${run.appVersion} (${run.build})`,
    device: `${run.device.name} · ${run.device.platform} ${run.device.osVersion} · ${run.device.ramGB} GB`,
    model: model.modelName,
    scenario: scenario.title,
    turn: turn.index + 1,
    check: headline.check,
    severity,
    expected: headline.expected,
    actual: headline.actual,
    alsoFound: others.map((item) => item.check),
    question: turn.prompt,
    raw: attempt.raw,
    tidied: attempt.tidied,
    final: attempt.final,
    ...(attempt.traceFinal !== undefined && attempt.traceFinal !== attempt.final
      ? { traceFinal: attempt.traceFinal }
      : {}),
    retries: attempt.retries,
    guards: {
      loopCut: loopGuardCutAnswer(attempt.raw, attempt.tidied),
      specialTokens: specialTokensIn(attempt.final),
    },
    prompt: {
      systemChars: attempt.systemChars,
      historyTurns: Math.max(
        0,
        attempt.promptMessages - SYSTEM_AND_CURRENT_MESSAGES
      ),
      lastUser: turn.prompt,
    },
    timings: attempt.timings,
    retriedOnce: !!retry,
    passedOnRetry: !!retry && severity === 'warn',
    canned: isCannedAnswer(attempt),
  };
};

export interface FailedTurn {
  record: FailedTurnRecord;
  turn: TurnResult;
}

export const failedTurns = (run: BenchmarkRun): FailedTurn[] =>
  run.models.flatMap((model) =>
    model.scenarios.flatMap((scenario) =>
      scenario.turns.flatMap((turn) => {
        if (!isUnfinishedVerdict(turn.verdict)) return [];
        const record = failedTurnRecord(
          run,
          model,
          scenario,
          turn,
          turn.verdict
        );
        return record ? [{ record, turn }] : [];
      })
    )
  );

export const failedTurnRecords = (run: BenchmarkRun): FailedTurnRecord[] =>
  failedTurns(run).map((item) => item.record);

const REVERB_ISSUE_NAME = 'Read aloud (Reverb)';

const reverbIssues = (reverb: ReverbResult | undefined): ModelIssue[] => {
  if (reverb?.status === 'error') {
    return [
      {
        model: REVERB_ISSUE_NAME,
        severity: 'fail',
        summary: reverb.error ?? 'failed',
      },
    ];
  }
  if (reverb?.status === 'skipped') {
    return [
      {
        model: REVERB_ISSUE_NAME,
        severity: 'warn',
        summary: `not tested: ${reverb.skippedReason ?? 'skipped'}`,
      },
    ];
  }
  return [];
};

export const modelIssues = (run: BenchmarkRun): ModelIssue[] => [
  ...modelIssuesOfChat(run),
  ...reverbIssues(run.reverb),
];

const modelIssuesOfChat = (run: BenchmarkRun): ModelIssue[] =>
  run.models.flatMap((model): ModelIssue[] => {
    if (model.skippedReason) {
      return [
        {
          model: model.modelName,
          severity: 'warn',
          summary: `not tested: ${model.skippedReason}`,
        },
      ];
    }
    if (model.loadError) {
      return [
        {
          model: model.modelName,
          severity: 'fail',
          summary: `did not load: ${model.loadError}`,
        },
      ];
    }
    const errors = model.scenarios.flatMap((scenario): ModelIssue[] =>
      scenario.error
        ? [
            {
              model: model.modelName,
              severity: 'fail',
              summary: `${scenario.title} stopped: ${scenario.error}`,
            },
          ]
        : []
    );
    const unfinished =
      runStatusOf(run) !== 'running' &&
      runStatusOf(run) !== 'finished' &&
      !isModelTested(model)
        ? [
            {
              model: model.modelName,
              severity: 'warn' as const,
              summary: `not finished: ${turnsDone(model) + variantTurnsFinished(model)} of ${turnsPlanned(model)} turns tested`,
            },
          ]
        : [];
    return [...errors, ...unfinished];
  });

export const failedTurnSentence = (record: FailedTurnRecord): string => {
  const retryNote = record.passedOnRetry ? ' (passed on retry)' : '';
  return `${record.model} · ${record.scenario} turn ${record.turn}: ${record.check}, expected ${record.expected}, got ${record.actual}${retryNote}.`;
};

const previousModelResult = (
  previousRuns: BenchmarkRun[],
  run: BenchmarkRun,
  modelName: string
): ModelResult | null => {
  const candidates = previousRuns
    .filter(
      (previous) =>
        runDeviceKey(previous) === runDeviceKey(run) &&
        previous.startedAt < run.startedAt
    )
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  for (const previous of candidates) {
    const model = previous.models.find(
      (candidate) =>
        candidate.modelName === modelName && candidate.loadMs !== undefined
    );
    if (model) return model;
  }
  return null;
};

const regressionOf = (
  model: string,
  where: string,
  metric: RegressionMetric,
  previous: number | null | undefined,
  current: number | null | undefined
): Regression | null => {
  if (!previous || current === null || current === undefined) return null;
  const change = (current - previous) / previous;
  const threshold = REGRESSION_THRESHOLDS[metric];
  const regressed = threshold < 0 ? change < threshold : change > threshold;
  return regressed ? { model, where, metric, previous, current, change } : null;
};

const generatedAttempt = (turn: TurnResult | undefined): TurnAttempt | null => {
  const attempt = turn?.attempts[0];
  return attempt && !isCannedAnswer(attempt) ? attempt : null;
};

const turnRegressions = (
  model: string,
  scenario: ScenarioResult,
  previousScenario: ScenarioResult
): (Regression | null)[] =>
  scenario.turns.flatMap((turn) => {
    const now = generatedAttempt(turn)?.timings;
    const before = generatedAttempt(
      previousScenario.turns.find((candidate) => candidate.index === turn.index)
    )?.timings;
    if (!now || !before) return [];
    const where = `${scenario.title} turn ${turn.index + 1}`;
    return [
      regressionOf(model, where, 'ttftMs', before.ttftMs, now.ttftMs),
      regressionOf(model, where, 'tokPerS', before.tokPerS, now.tokPerS),
      regressionOf(model, where, 'turnMs', before.turnMs, now.turnMs),
    ];
  });

const modelRegressions = (
  current: ModelResult,
  previous: ModelResult
): Regression[] => {
  const name = current.modelName;
  const found: (Regression | null)[] = [
    regressionOf(name, 'load', 'loadMs', previous.loadMs, current.loadMs),
    regressionOf(
      name,
      'speed test',
      'tokPerS',
      previous.speed?.tokPerS,
      current.speed?.tokPerS
    ),
    regressionOf(
      name,
      'speed test',
      'ttftMs',
      previous.speed?.ttftMs,
      current.speed?.ttftMs
    ),
    regressionOf(
      name,
      'speed test',
      'peakMemoryBytes',
      previous.speed?.peakMemoryBytes,
      current.speed?.peakMemoryBytes
    ),
  ];
  for (const scenario of current.scenarios) {
    const before = previous.scenarios.find(
      (candidate) => candidate.scenarioId === scenario.scenarioId
    );
    if (before) found.push(...turnRegressions(name, scenario, before));
  }
  return found.filter((item): item is Regression => item !== null);
};

export const compareWithPreviousRuns = (
  run: BenchmarkRun,
  previousRuns: BenchmarkRun[]
): Regression[] =>
  run.models.flatMap((model) => {
    if (model.loadMs === undefined) return [];
    const previous = previousModelResult(previousRuns, run, model.modelName);
    return previous ? modelRegressions(model, previous) : [];
  });

const METRIC_LABELS: Record<RegressionMetric, string> = {
  loadMs: 'load time',
  ttftMs: 'time to first token',
  tokPerS: 'tokens per second',
  turnMs: 'turn time',
  peakMemoryBytes: 'process peak memory',
};

const formatMetric = (metric: RegressionMetric, value: number): string => {
  switch (metric) {
    case 'tokPerS':
      return `${value.toFixed(1)} tok/s`;
    case 'peakMemoryBytes':
      return `${(value / 1024 ** 3).toFixed(2)} GB`;
    default:
      return `${Math.round(value)} ms`;
  }
};

export const regressionSentence = (regression: Regression): string => {
  const percent = Math.round(regression.change * 100);
  const signed = percent > 0 ? `+${percent}` : `${percent}`;
  return `${regression.model} · ${regression.where}: ${METRIC_LABELS[regression.metric]} ${formatMetric(regression.metric, regression.previous)} → ${formatMetric(regression.metric, regression.current)} (${signed} %).`;
};

const VERDICT_WORDS: Record<Verdict, string> = {
  pass: 'green',
  warn: 'yellow',
  fail: 'red',
};

export const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

export const chatTokPerSMedian = (model: ModelResult): number | null =>
  median(
    model.scenarios.flatMap((scenario) =>
      scenario.turns.flatMap((turn) => {
        const attempt = turn.attempts.at(-1);
        const tokPerS = attempt?.timings.tokPerS ?? null;
        return attempt && !isCannedAnswer(attempt) && tokPerS && tokPerS > 0
          ? [tokPerS]
          : [];
      })
    )
  );

export const formatTokPerS = (value: number | null | undefined): string =>
  value === null || value === undefined ? '–' : value.toFixed(1);

export const passedTurnCount = (scenario: ScenarioResult): number =>
  scenario.turns.filter((turn) => turn.verdict === 'pass').length;

const scenarioCell = (scenario: ScenarioResult | undefined): string =>
  scenario
    ? `${VERDICT_WORDS[scenario.verdict]} ${passedTurnCount(scenario)}/${scenario.turns.length}`
    : '–';

const scenarioTitles = (run: BenchmarkRun): string[] => [
  ...new Set(
    run.models.flatMap((model) =>
      model.scenarios.map((scenario) => scenario.title)
    )
  ),
];

const summaryTable = (run: BenchmarkRun): string[] => {
  const titles = scenarioTitles(run);
  const header = [
    'Model',
    'Result',
    'Load',
    'Speed-test tok/s',
    'Chat tok/s (median)',
    'Process peak (GB)',
    ...titles,
  ];
  const rows = run.models.map((model) => [
    model.modelName,
    VERDICT_WORDS[model.verdict],
    model.loadMs === undefined ? '–' : `${(model.loadMs / 1000).toFixed(1)} s`,
    formatTokPerS(model.speed?.tokPerS),
    formatTokPerS(chatTokPerSMedian(model)),
    model.speed ? (model.speed.peakMemoryBytes / 1024 ** 3).toFixed(2) : '–',
    ...titles.map((title) =>
      scenarioCell(model.scenarios.find((item) => item.title === title))
    ),
  ]);
  return [header, header.map(() => '---'), ...rows].map(
    (cells) => `| ${cells.join(' | ')} |`
  );
};

const formatSeconds = (ms: number | null | undefined): string =>
  ms === null || ms === undefined ? '–' : `${(ms / 1000).toFixed(1)} s`;

const formatGB = (bytes: number | null | undefined): string =>
  bytes === null || bytes === undefined ? '–' : (bytes / 1024 ** 3).toFixed(2);

export const formatRealTimeFactor = (
  value: number | null | undefined
): string => (value === null || value === undefined ? '–' : value.toFixed(2));

export const reverbSummaryLine = (reverb: ReverbResult): string => {
  if (reverb.status === 'skipped') {
    return `skipped: ${reverb.skippedReason ?? 'no reason given'}`;
  }
  if (reverb.status === 'running') return 'running';
  const { aggregate } = reverb;
  const parts = [
    `load ${formatSeconds(reverb.modelLoadMs)}`,
    `first audio ${formatSeconds(aggregate?.medianTimeToFirstAudioMs)}`,
    `RTF ${formatRealTimeFactor(aggregate?.medianRealTimeFactor)}`,
    `peak ${formatGB(reverb.peakMemoryBytes)} GB`,
  ];
  return reverb.status === 'error'
    ? `failed: ${reverb.error ?? 'unknown error'} (${parts.join(', ')})`
    : parts.join(', ');
};

const reverbMarkdown = (reverb: ReverbResult): string[] => {
  const header = ['Text', 'Voice', 'First audio', 'Synthesis', 'Audio', 'RTF'];
  const rows = reverb.texts.map((text) => [
    text.id,
    text.voice,
    formatSeconds(text.timeToFirstAudioMs),
    formatSeconds(text.synthesisMs),
    text.audioSeconds === null ? '–' : `${text.audioSeconds.toFixed(1)} s`,
    text.error
      ? `error: ${text.error}`
      : formatRealTimeFactor(text.realTimeFactor),
  ]);
  const table = [header, header.map(() => '---'), ...rows].map(
    (cells) => `| ${cells.join(' | ')} |`
  );
  return [
    '',
    '## Read aloud (Reverb)',
    '',
    `With ${reverb.chatModel ?? 'no chat model'} loaded, quality ${reverb.quality}, speed ${reverb.speed}×: ${reverbSummaryLine(reverb)}.`,
    ...(reverb.texts.length > 0 ? ['', ...table] : []),
  ];
};

export interface CopyContext {
  comparison?: RunComparison | null;
  records?: RecordBook | null;
}

const categoryLines = (
  run: BenchmarkRun,
  comparison: RunComparison | null | undefined
): string[] => {
  const categories = categoryScores(run);
  if (categories.length === 0) return [];
  return [
    '',
    '## Categories',
    '',
    ...categories.map((category) => {
      const delta = formatDelta(comparison?.categoryDeltas[category.id]);
      return `- ${category.title}: ${Math.round(category.percent)}%${delta ? ` (${delta} vs previous run)` : ''}`;
    }),
  ];
};

const comparisonLines = (comparison: RunComparison | null | undefined) =>
  comparison
    ? [
        '',
        `Previous finished run on this device: ${comparison.previous.appVersion} (${comparison.previous.build}), ${comparison.previous.startedAt}, score change ${formatDelta(comparison.scoreDelta) || 'not comparable'}.`,
      ]
    : [];

const recordLines = (
  run: BenchmarkRun,
  records: RecordBook | null | undefined
): string[] =>
  run.records || records
    ? [
        '',
        '## Records',
        '',
        '```json',
        JSON.stringify(run.records ?? records, null, 2),
        '```',
      ]
    : [];

export const copyForAiMarkdown = (
  run: BenchmarkRun,
  regressions: Regression[],
  context: CopyContext = {}
): string => {
  const records = failedTurnRecords(run);
  const issues = modelIssues(run);
  const lines = [
    `# Private Mind dev benchmark — ${run.appVersion} (${run.build})`,
    '',
    `${run.device.name}, ${run.device.platform} ${run.device.osVersion}, ${run.device.ramGB} GB RAM. Mode ${run.mode}, started ${run.startedAt}, status ${runStatusOf(run)}${run.finishedAt ? ` at ${run.finishedAt}` : ''}.`,
    '',
    ...summaryTable(run),
    ...comparisonLines(context.comparison),
    ...categoryLines(run, context.comparison),
  ];
  if (issues.length > 0) {
    lines.push('', '## Models not tested or stopped', '');
    lines.push(
      ...issues.map(
        (issue) =>
          `- ${issue.model} (${VERDICT_WORDS[issue.severity]}): ${issue.summary}`
      )
    );
  }
  if (run.reverb) lines.push(...reverbMarkdown(run.reverb));
  lines.push('', `## Failed turns (${records.length})`);
  for (const record of records) {
    lines.push(
      '',
      `### ${failedTurnSentence(record)}`,
      '',
      '```json',
      JSON.stringify(record, null, 2),
      '```'
    );
  }
  if (regressions.length > 0) {
    lines.push('', '## Slower than the previous run on this device', '');
    lines.push(...regressions.map((item) => `- ${regressionSentence(item)}`));
  }
  lines.push(...recordLines(run, context.records));
  return `${lines.join('\n')}\n`;
};

export const reportFileName = (run: BenchmarkRun): string =>
  `${run.startedAt.replace(/[:.]/g, '-')}-${run.build}.json`;

export const reportDirectory = (): string => traceDirectory(REPORT_DIRECTORY);

const writeReport = (path: string, run: BenchmarkRun): Promise<void> =>
  writeFile(path, JSON.stringify(run, null, 2), 'utf8');

export const saveRunReport = async (run: BenchmarkRun): Promise<string> => {
  const directory = reportDirectory();
  await mkdir(directory);
  const path = `${directory}/${reportFileName(run)}`;
  await writeReport(path, run);
  return path;
};

export interface SavedReport {
  path: string;
  run: BenchmarkRun;
}

const readRun = async (path: string): Promise<BenchmarkRun | null> => {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8')) as BenchmarkRun;
    return Array.isArray(parsed.models) && parsed.device ? parsed : null;
  } catch {
    return null;
  }
};

export const loadSavedReports = async (): Promise<SavedReport[]> => {
  try {
    const entries = await readDir(reportDirectory());
    const reports = await Promise.all(
      entries
        .filter((entry) => entry.name.endsWith('.json'))
        .map(async (entry) => ({
          path: entry.path,
          run: await readRun(entry.path),
        }))
    );
    return reports.filter(
      (report): report is SavedReport => report.run !== null
    );
  } catch {
    return [];
  }
};

export const loadSavedRuns = async (): Promise<BenchmarkRun[]> =>
  (await loadSavedReports()).map((report) => report.run);

const neverClosed = (run: BenchmarkRun): boolean =>
  run.status === 'running' || (run.status === undefined && !run.finishedAt);

export const closeAbandonedReports = async (): Promise<SavedReport[]> => {
  const reports = await loadSavedReports();
  for (const report of reports.filter((item) => neverClosed(item.run))) {
    closeRun(report.run, 'interrupted');
    try {
      await writeReport(report.path, report.run);
    } catch (error) {
      console.warn(`Dev benchmark report not closed ${String(error)}`);
    }
  }
  return reports;
};

export const resumableReport = (
  reports: SavedReport[],
  deviceId: string,
  build: string
): SavedReport | null => {
  const latest = reports
    .filter(
      ({ run }) =>
        run.mode !== 'quick' &&
        run.device.id === deviceId &&
        run.build === build
    )
    .sort((a, b) => b.run.startedAt.localeCompare(a.run.startedAt))[0];
  return latest && runStatusOf(latest.run) !== 'finished' ? latest : null;
};
