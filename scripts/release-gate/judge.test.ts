import * as fs from 'fs';
import {
  runTurnChecks,
  verdictAfterRetry,
  verdictOf,
} from '../../utils/devBenchmark/checks';
import {
  DEV_BENCHMARK_SCENARIOS,
  retryTimeoutMs,
} from '../../utils/devBenchmark/scenarios';
import { runsBaseSet } from '../../utils/devBenchmark/modePlan';
import { runMeasures } from '../../utils/devBenchmark/records';
import { gateScore, type JudgedTurn } from '../../utils/devBenchmark/score';
import {
  STANDARD_SUITES,
  standardScenarioById,
} from '../../utils/devBenchmark/standard/suites';
import type { CheckFinding, Scenario } from '../../utils/devBenchmark/types';

interface JudgeInput {
  label: string;
  file?: string;
  report?: unknown;
  simulator?: boolean;
}

const inputPath = process.env.RELEASE_GATE_JUDGE_INPUT;
const outputPath = process.env.RELEASE_GATE_JUDGE_OUTPUT;

const scenarioById = (id: string): Scenario | undefined =>
  DEV_BENCHMARK_SCENARIOS.find((scenario) => scenario.id === id);

const median = (values: number[]): number | null => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const judgeReverb = (reverb: any) =>
  reverb
    ? {
        status: reverb.status,
        error: reverb.error ?? null,
        skipped: reverb.skippedReason ?? null,
        chatModel: reverb.chatModel ?? null,
        modelLoadMs: reverb.modelLoadMs ?? null,
        peakMemoryBytes: reverb.peakMemoryBytes ?? null,
        realTimeFactor: reverb.aggregate?.realTimeFactor ?? null,
        medianRealTimeFactor: reverb.aggregate?.medianRealTimeFactor ?? null,
        medianTimeToFirstAudioMs:
          reverb.aggregate?.medianTimeToFirstAudioMs ?? null,
      }
    : null;

const judgeAttempts = (
  scenario: Scenario,
  turn: Scenario['turns'][number],
  saved: any
) => {
  const findings: CheckFinding[][] = saved.attempts.map(
    (attempt: any, index: number) =>
      runTurnChecks({
        traceFinal: attempt.final,
        canned: false,
        ...attempt,
        turn,
        turnTimeoutMs:
          index === 0 ? scenario.turnTimeoutMs : retryTimeoutMs(scenario),
      })
  );
  const verdicts = findings.map(verdictOf);
  return {
    findings,
    verdicts,
    after: verdictAfterRetry(verdicts[0]!, verdicts[1] ?? null),
  };
};

const judgeVariants = (model: any, judgedTurns: JudgedTurn[]) => {
  const variantTurns: unknown[] = [];
  for (const result of model.variantScenarios ?? []) {
    const scenario = scenarioById(result.scenarioId);
    if (!scenario || !result.variant) continue;
    for (const saved of result.turns) {
      const turn = scenario.turns[saved.index];
      if (!turn) continue;
      const { after, findings } = judgeAttempts(scenario, turn, saved);
      judgedTurns.push({
        model: model.modelName,
        scenario: scenario.id,
        index: saved.index,
        passed: after !== 'fail',
        variant: result.variant,
      });
      variantTurns.push({
        variant: result.variant,
        scenario: scenario.id,
        index: saved.index,
        after,
        afterChecks: (findings[1] ?? findings[0]!)
          .filter((finding) => finding.severity === 'fail')
          .map((finding) => finding.check),
        ttftMs: saved.attempts.at(-1)?.timings?.ttftMs ?? null,
      });
    }
  }
  return variantTurns;
};

const standardSuitesMeta = () =>
  STANDARD_SUITES.map((suite) => ({
    id: suite.id,
    title: suite.title,
    scenario: suite.scenarioId,
    chance: suite.chance,
  }));

const judgeStandard = (model: any) => {
  const standardTurns: unknown[] = [];
  for (const result of model.standardScenarios ?? []) {
    const scenario = standardScenarioById(result.scenarioId);
    if (!scenario) continue;
    for (const saved of result.turns) {
      const turn = scenario.turns[saved.index];
      if (!turn?.standard) continue;
      const identity = {
        suite: scenario.suite,
        scenario: scenario.id,
        item: turn.standard.item,
        index: saved.index,
      };
      if (saved.skipped || saved.attempts.length === 0) {
        standardTurns.push({ ...identity, skipped: true });
        continue;
      }
      const { findings, verdicts } = judgeAttempts(scenario, turn, saved);
      standardTurns.push({
        ...identity,
        skipped: false,
        after: verdicts[0],
        afterChecks: findings[0]!
          .filter((finding) => finding.severity === 'fail')
          .map((finding) => finding.check),
      });
    }
  }
  return standardTurns;
};

const judgeReport = (report: any) => {
  const judgedTurns: JudgedTurn[] = [];
  const models = report.models.map((model: any) => {
    const turns: unknown[] = [];
    const chatTokPerS: number[] = [];
    for (const result of model.scenarios ?? []) {
      const scenario = scenarioById(result.scenarioId);
      if (!scenario) continue;
      for (const saved of result.turns) {
        const turn = scenario.turns[saved.index];
        if (!turn) continue;
        const { findings, verdicts } = judgeAttempts(scenario, turn, saved);
        const tokPerS = saved.attempts[0]?.timings?.tokPerS;
        if (typeof tokPerS === 'number') chatTokPerS.push(tokPerS);
        judgedTurns.push({
          model: model.modelName,
          scenario: scenario.id,
          index: saved.index,
          passed:
            verdictAfterRetry(verdicts[0]!, verdicts[1] ?? null) !== 'fail',
        });
        turns.push({
          scenario: scenario.id,
          index: saved.index,
          language: turn.language,
          first: verdicts[0],
          after: verdictAfterRetry(verdicts[0]!, verdicts[1] ?? null),
          checks: findings[0]!
            .filter((finding) => finding.severity === 'fail')
            .map((finding) => finding.check),
          afterChecks: (findings[1] ?? findings[0]!)
            .filter((finding) => finding.severity === 'fail')
            .map((finding) => finding.check),
          ttftMs: saved.attempts[0]?.timings?.ttftMs ?? null,
        });
      }
    }
    return {
      name: model.modelName,
      loadError: model.loadError ?? null,
      skipped: model.skippedReason ?? null,
      loadMs: model.loadMs ?? null,
      testTokPerS: model.speed?.tokPerS ?? null,
      peakMemoryBytes: model.speed?.peakMemoryBytes ?? null,
      chatTokPerS: median(chatTokPerS),
      turns,
      variantTurns: judgeVariants(model, judgedTurns),
      variantPeakMemory: model.variantPeakMemory ?? {},
      standardTurns: judgeStandard(model),
    };
  });
  const scoresBaseSet = runsBaseSet(report.mode);
  return {
    appVersion: report.appVersion,
    build: report.build,
    device: report.device,
    seed: report.seed ?? null,
    status: report.status,
    mode: report.mode,
    embeddingModel: report.embeddingModel ?? null,
    models,
    reverb: judgeReverb(report.reverb),
    standardSuites: standardSuitesMeta(),
    score: scoresBaseSet ? gateScore(report, judgedTurns) : null,
    measures: scoresBaseSet ? runMeasures(report, judgedTurns) : null,
  };
};

const judge = inputPath && outputPath ? it : it.skip;

judge('judges dev benchmark reports with the current checks', () => {
  const inputs: JudgeInput[] = JSON.parse(fs.readFileSync(inputPath!, 'utf8'));
  const runs = inputs.map(({ label, file, report, simulator = false }) => ({
    label,
    simulator,
    ...judgeReport(report ?? JSON.parse(fs.readFileSync(file!, 'utf8'))),
  }));
  fs.writeFileSync(outputPath!, JSON.stringify({ runs }, null, 1));
});
