import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { judgeRuns } from './known.mjs';

const EXAMPLES_SHOWN = 6;

export const inputsFor = (files) =>
  files.map((file) => ({
    label: path.relative(process.cwd(), file),
    file: path.resolve(file),
  }));

const fmt = (value, digits = 1) =>
  value === null || value === undefined ? '–' : Number(value).toFixed(digits);

export const summarizeRun = (run) => {
  const { rejudge, score } = run;
  return {
    label: run.label,
    deviceKey: run.deviceKey,
    appVersion: `${run.appVersion} (${run.build})`,
    storedScoreVersion: rejudge.stored.scoreVersion,
    qualityV1: rejudge.stored.passRate,
    qualityV1Score: rejudge.stored.quality,
    qualityV2: score?.quality ?? null,
    qualityAllModelsV2: score?.allModels?.quality ?? null,
    firstTryPassRate: score?.firstTryPassRate ?? null,
    totalV1: rejudge.stored.total,
    totalV2: score?.total ?? null,
    basis: score?.basis ?? null,
    passRateStored: rejudge.stored.passRate,
    passRateRejudged: rejudge.rejudgedPassRate,
    falsePositivesRemoved: rejudge.falsePositivesRemoved,
    newlyCaught: rejudge.newlyCaught,
    newlyCaughtByContent: rejudge.newlyCaughtByContent,
    skippedDrifted: rejudge.skippedDrifted,
    removedExamples: rejudge.removedExamples.slice(0, EXAMPLES_SHOWN),
    caughtExamples: rejudge.caughtExamples.slice(0, EXAMPLES_SHOWN),
  };
};

export const formatSummary = (runs) => {
  const lines = [
    '| Run | Device | Build | Pass rate v1 (stored) | Pass rate (rejudged) | Quality v2 (reference) | Quality v2 (all models) | First try | Total v1 | Total v2 | False positives removed | Newly caught | of which content | Prompt drift skipped |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const run of runs.map(summarizeRun)) {
    lines.push(
      `| ${run.label} | ${run.deviceKey} | ${run.appVersion} | ${fmt(run.passRateStored)}% | ${fmt(run.passRateRejudged)}% | ${fmt(run.qualityV2, 0)} | ${fmt(run.qualityAllModelsV2, 0)} | ${fmt(run.firstTryPassRate, 0)}% | ${fmt(run.totalV1, 0)} (v${run.storedScoreVersion}) | ${fmt(run.totalV2, 0)} (${run.basis ?? '–'}) | ${run.falsePositivesRemoved} | ${run.newlyCaught} | ${run.newlyCaughtByContent} | ${run.skippedDrifted} |`
    );
  }
  for (const run of runs.map(summarizeRun)) {
    if (run.removedExamples.length) {
      lines.push(
        '',
        `${run.label}: no longer failing: ${run.removedExamples.join('; ')}`
      );
    }
    if (run.caughtExamples.length) {
      lines.push(
        `${run.label}: newly failing: ${run.caughtExamples.join('; ')}`
      );
    }
  }
  return lines.join('\n');
};

export const rejudgeFiles = (files, outputFile) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-gate-rejudge-'));
  const input = path.join(dir, 'input.json');
  const output = outputFile ?? path.join(dir, 'judged.json');
  fs.writeFileSync(input, JSON.stringify(inputsFor(files)));
  judgeRuns(input, output);
  const { runs } = JSON.parse(fs.readFileSync(output, 'utf8'));
  return { runs, output, summary: formatSummary(runs) };
};
