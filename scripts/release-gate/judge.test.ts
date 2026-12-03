import * as fs from 'fs';
import {
  CHECK_VERSIONS,
  primaryFinding,
  runTurnChecks,
  secondaryFailures,
  verdictAfterRetry,
  verdictOf,
} from '../../utils/devBenchmark/checks';
import { runDeviceKey } from '../../utils/devBenchmark/deviceKey';
import {
  MODEL_CATALOG_IDS,
  modelCatalogId,
  REFERENCE_MODEL_IDS,
} from '../../utils/devBenchmark/modelKeys';
import {
  runScenarioSetVersion,
  SCENARIO_SET_VERSION,
  suiteHashFor,
} from '../../utils/devBenchmark/suite';
import {
  DEV_BENCHMARK_SCENARIOS,
  retryTimeoutMs,
} from '../../utils/devBenchmark/scenarios';
import { modelMeasures } from '../../utils/devBenchmark/modelMeasures';
import {
  extendedScenarioById,
  extendedSuiteOfScenario,
  EXTENDED_SCENARIOS,
} from '../../utils/devBenchmark/extended/suites';
import { runsBaseSet } from '../../utils/devBenchmark/modePlan';
import { runMeasures } from '../../utils/devBenchmark/records';
import {
  gateScore,
  SCORE_VERSION,
  type JudgedTurn,
} from '../../utils/devBenchmark/score';
import {
  STANDARD_SCENARIOS,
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

const catalogPath = process.env.RELEASE_GATE_CATALOG_OUTPUT;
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

const failedChecks = (findings: CheckFinding[]): string[] => {
  const primary = primaryFinding(findings);
  return primary ? [primary.check] : [];
};

const secondaryChecks = (findings: CheckFinding[]): string[] =>
  secondaryFailures(findings).map((finding) => finding.check);

const scenarioCatalog = () => ({
  scenarioSetVersion: SCENARIO_SET_VERSION,
  scoreVersion: SCORE_VERSION,
  checkVersions: CHECK_VERSIONS,
  referenceModels: REFERENCE_MODEL_IDS,
  scenarios: Object.fromEntries(
    [
      ...DEV_BENCHMARK_SCENARIOS,
      ...STANDARD_SCENARIOS,
      ...EXTENDED_SCENARIOS,
    ].map((scenario) => [
      scenario.id,
      {
        version: scenario.version,
        turnIds: scenario.turns.map((turn) => turn.id),
      },
    ])
  ),
  models: MODEL_CATALOG_IDS,
});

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
        turnId: turn.id,
        afterChecks: failedChecks(findings[1] ?? findings[0]!),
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
    const scenario =
      standardScenarioById(result.scenarioId) ??
      extendedScenarioById(result.scenarioId);
    if (!scenario) continue;
    for (const saved of result.turns) {
      const turn = scenario.turns[saved.index];
      const expectation = turn?.standard ?? turn?.extended;
      if (!turn || !expectation) continue;
      const identity = {
        suite:
          scenario.suite ??
          turn.extended?.suite ??
          extendedSuiteOfScenario(scenario.id)?.id,
        scenario: scenario.id,
        item: expectation.item,
        index: saved.index,
        turnId: turn.id,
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
        afterChecks: failedChecks(findings[0]!),
      });
    }
  }
  return standardTurns;
};

const storedTurnFailed = (saved: any): boolean => saved.verdict === 'fail';

const percentOf = (part: number, whole: number): number =>
  whole ? Math.round((1000 * part) / whole) / 10 : 0;

const judgeReport = (report: any) => {
  const judgedTurns: JudgedTurn[] = [];
  const rejudged = {
    turns: 0,
    skippedDrifted: 0,
    storedFailed: 0,
    nowFailed: 0,
    falsePositivesRemoved: 0,
    newlyCaught: 0,
    newlyCaughtByContent: 0,
    removedExamples: [] as string[],
    caughtExamples: [] as string[],
  };
  const models = report.models.map((model: any) => {
    const turns: unknown[] = [];
    const chatTokPerS: number[] = [];
    for (const result of model.scenarios ?? []) {
      const scenario = scenarioById(result.scenarioId);
      if (!scenario) continue;
      for (const saved of result.turns) {
        const turn = scenario.turns[saved.index];
        if (!turn) continue;
        if (saved.prompt !== undefined && saved.prompt !== turn.prompt) {
          rejudged.skippedDrifted += 1;
          continue;
        }
        const { findings, verdicts } = judgeAttempts(scenario, turn, saved);
        const after = verdictAfterRetry(verdicts[0]!, verdicts[1] ?? null);
        const tokPerS = saved.attempts[0]?.timings?.tokPerS;
        if (typeof tokPerS === 'number') chatTokPerS.push(tokPerS);
        const countedStored = !turn.smoke;
        if (countedStored) {
          rejudged.turns += 1;
          const was = storedTurnFailed(saved);
          const now = after === 'fail';
          if (was) rejudged.storedFailed += 1;
          if (now) rejudged.nowFailed += 1;
          const label = `${model.modelName} · ${turn.id}`;
          if (was && !now) {
            rejudged.falsePositivesRemoved += 1;
            rejudged.removedExamples.push(label);
          }
          if (!was && now) {
            rejudged.newlyCaught += 1;
            rejudged.caughtExamples.push(label);
            const final = findings[1] ?? findings[0]!;
            if (final.some((item) => item.check === 'content-missing')) {
              rejudged.newlyCaughtByContent += 1;
            }
          }
        }
        judgedTurns.push({
          model: model.modelName,
          scenario: scenario.id,
          index: saved.index,
          passed: after !== 'fail',
          firstTry: verdicts[0] !== 'fail',
          smoke: !!turn.smoke,
        });
        turns.push({
          scenario: scenario.id,
          index: saved.index,
          turnId: turn.id,
          language: turn.language,
          smoke: !!turn.smoke,
          first: verdicts[0],
          after,
          checks: failedChecks(findings[0]!),
          secondaryChecks: secondaryChecks(findings[0]!),
          afterChecks: failedChecks(findings[1] ?? findings[0]!),
          ttftMs: saved.attempts[0]?.timings?.ttftMs ?? null,
        });
      }
    }
    return {
      name: model.modelName,
      catalogId: modelCatalogId(model),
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
      measures: modelMeasures(report, model, judgedTurns),
    };
  });
  const scoresBaseSet = runsBaseSet(report.mode);
  const score = scoresBaseSet ? gateScore(report, judgedTurns) : null;
  return {
    appVersion: report.appVersion,
    build: report.build,
    startedAt: report.startedAt,
    scoreVersion: SCORE_VERSION,
    device: report.device,
    deviceKey: runDeviceKey(report),
    scenarioSetVersion: runScenarioSetVersion(report),
    storedScenarioSetVersion: report.scenarioSetVersion ?? null,
    suiteHash: report.suiteHash ?? null,
    currentSuiteHash: suiteHashFor(report.mode),
    webSource: report.webSource ?? 'live',
    seed: report.seed ?? null,
    status: report.status,
    mode: report.mode,
    embeddingModel: report.embeddingModel ?? null,
    models,
    reverb: judgeReverb(report.reverb),
    standardSuites: standardSuitesMeta(),
    score,
    measures: scoresBaseSet ? runMeasures(report, judgedTurns) : null,
    rejudge: {
      ...rejudged,
      stored: {
        scoreVersion: report.score?.scoreVersion ?? 1,
        total: report.score?.total ?? null,
        quality: report.score?.quality ?? null,
        passRate: percentOf(
          rejudged.turns - rejudged.storedFailed,
          rejudged.turns
        ),
      },
      rejudgedPassRate: percentOf(
        rejudged.turns - rejudged.nowFailed,
        rejudged.turns
      ),
    },
  };
};

const judge = inputPath && outputPath ? it : it.skip;

const writeCatalog = catalogPath ? it : it.skip;

writeCatalog(
  'writes the scenario and model catalog the keys are built from',
  () => {
    fs.writeFileSync(catalogPath!, JSON.stringify(scenarioCatalog(), null, 1));
  }
);

judge('judges dev benchmark reports with the current checks', () => {
  const inputs: JudgeInput[] = JSON.parse(fs.readFileSync(inputPath!, 'utf8'));
  const runs = inputs.map(({ label, file, report, simulator = false }) => ({
    label,
    simulator,
    ...judgeReport(report ?? JSON.parse(fs.readFileSync(file!, 'utf8'))),
  }));
  fs.writeFileSync(
    outputPath!,
    JSON.stringify({ catalog: scenarioCatalog(), runs }, null, 1)
  );
});
