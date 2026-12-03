import type { BenchmarkRun, ModelResult } from '../types';
import {
  alwaysSameLetterShare,
  effectiveLength,
  extendedSuiteScores,
  longContextByLength,
  modelExtendedScore,
  ragBreakdown,
  shuffleRobustness,
  type Tally,
} from './results';
import type { LadderStep, StatSummary } from './speedTypes';

export interface ReportSection {
  title: string;
  lines: string[];
}

export interface ModelExtendedReport {
  modelName: string;
  score: number | null;
  sections: ReportSection[];
}

const BYTES_PER_MB = 1024 * 1024;
const PERCENT = 100;

const round = (value: number | null | undefined, digits = 0): string =>
  value === null || value === undefined ? '–' : value.toFixed(digits);

const statText = (stat: StatSummary | null, digits = 1): string =>
  stat
    ? `${round(stat.median, digits)} (${round(stat.min, digits)}–${round(stat.max, digits)})`
    : '–';

const tallyText = (label: string, tally: Tally): string =>
  `${label}: ${tally.correct}/${tally.judged}`;

const ladderLine = (step: LadderStep): string =>
  step.skipped
    ? `${step.requestedTokens} in: skipped, ${step.skipped}`
    : `${step.promptTokens ?? step.requestedTokens} in: prefill ${statText(step.prefillTokPerS, 0)} tok/s, decode ${statText(step.decodeTokPerS)} tok/s, first token ${statText(step.ttftMs, 0)} ms`;

const suiteSection = (model: ModelResult): ReportSection => ({
  title: 'Suites',
  lines: extendedSuiteScores(model).map((suite) => {
    const interval = suite.interval
      ? `, 95% ${round(suite.interval.low)}–${round(suite.interval.high)}%`
      : '';
    const above =
      suite.normalized !== null && suite.normalized !== suite.percent
        ? `, above chance ${round(suite.normalized)}%`
        : '';
    return `${suite.title}: ${round(suite.percent)}% (${suite.correct}/${suite.judged}${interval}${above})`;
  }),
});

const ragSection = (model: ModelResult): ReportSection => {
  const rag = ragBreakdown(model);
  return {
    title: 'Document faithfulness',
    lines: [
      tallyText('Answerable', rag.answerable),
      tallyText('Unanswerable, refused without a citation', rag.unanswerable),
      tallyText('Counterfactual, followed the document', rag.counterfactual),
    ].filter((line) => !line.endsWith('/0')),
  };
};

const shuffleSection = (model: ModelResult): ReportSection => {
  const share = alwaysSameLetterShare(model);
  return {
    title: 'Option shuffle',
    lines: [
      ...shuffleRobustness(model).map(
        (item) =>
          `${item.suite}: ${round(item.original)}% → ${round(item.shuffled)}%${item.delta === null ? '' : ` (${item.delta >= 0 ? '+' : ''}${round(item.delta)})`}`
      ),
      ...(share === null
        ? []
        : [`Same letter chosen for ${round(share * PERCENT)}% of answers`]),
    ],
  };
};

const longContextSection = (model: ModelResult): ReportSection => {
  const lengths = longContextByLength(model);
  const effective = effectiveLength(lengths);
  return {
    title: 'Long context',
    lines: [
      ...lengths.map(
        (length) =>
          `${length.tokens} tokens: ${length.correct}/${length.judged}`
      ),
      ...(lengths.length
        ? [
            effective === null
              ? 'No length reaches 80%'
              : `Effective length at 80%: ${effective} tokens`,
          ]
        : []),
    ],
  };
};

const speedSection = (model: ModelResult): ReportSection => {
  const protocol = model.speedProtocol;
  if (!protocol) return { title: 'Speed protocol', lines: [] };
  const golden =
    protocol.golden.status === 'mismatch'
      ? 'Greedy output no longer matches the stored one: speed excluded from the score'
      : `Accuracy gate: ${protocol.golden.status}`;
  return {
    title: `Speed protocol (${protocol.warmups} warm-up, ${protocol.repeats} timed, ${protocol.outputTokens} out)`,
    lines: [golden, ...protocol.ladder.map(ladderLine)],
  };
};

const sustainedSection = (model: ModelResult): ReportSection => {
  const sustained = model.sustained;
  if (!sustained) return { title: 'Sustained decode', lines: [] };
  return {
    title: `Sustained decode (${sustained.durationSeconds} s)`,
    lines: [
      ...sustained.windows.map(
        (window) =>
          `${window.startSeconds}–${window.startSeconds + sustained.windowSeconds} s: ${round(window.tokPerS, 1)} tok/s`
      ),
      ...(sustained.lastOverFirst === null
        ? []
        : [`Last window over first: ${round(sustained.lastOverFirst, 2)}`]),
    ],
  };
};

const deviceSection = (model: ModelResult): ReportSection => {
  const ledger = model.memoryLedger;
  const mb = (bytes: number | null | undefined) =>
    bytes === null || bytes === undefined
      ? '–'
      : `${round(bytes / BYTES_PER_MB)} MB`;
  const stamps = model.telemetry ?? [];
  return {
    title: 'Device',
    lines: [
      ...(ledger
        ? [
            `Memory before load ${mb(ledger.beforeLoadBytes)}, after load ${mb(ledger.afterLoadBytes)}, lowest free ${mb(ledger.minAvailableBytes)}`,
          ]
        : []),
      ...stamps.map(
        (stamp) =>
          `${stamp.label}: thermal ${stamp.thermalState ?? '–'}, free ${mb(stamp.availableMemoryBytes)}, battery ${stamp.batteryLevel === null ? '–' : `${round(stamp.batteryLevel * PERCENT)}%`}`
      ),
    ],
  };
};

export const modelExtendedReport = (
  model: ModelResult
): ModelExtendedReport => ({
  modelName: model.modelName,
  score: modelExtendedScore(model),
  sections: [
    speedSection(model),
    sustainedSection(model),
    suiteSection(model),
    ragSection(model),
    shuffleSection(model),
    longContextSection(model),
    deviceSection(model),
  ].filter((section) => section.lines.length > 0),
});

export const extendedReports = (run: BenchmarkRun): ModelExtendedReport[] =>
  run.models
    .filter((model) => !model.skippedReason && !model.loadError)
    .map(modelExtendedReport);
