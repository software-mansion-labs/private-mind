import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadJudgedRuns } from './matrix.mjs';
import { compareBuilds } from './stats.mjs';

export const itemOutcomes = (runs) => {
  const byModel = new Map();
  for (const run of runs) {
    for (const model of run.models) {
      const outcomes = byModel.get(model.catalogId ?? model.name) ?? new Map();
      for (const turn of model.standardTurns ?? []) {
        if (turn.skipped) continue;
        outcomes.set(turn.turnId, turn.after !== 'fail');
      }
      for (const turn of model.turns ?? []) {
        outcomes.set(turn.turnId, turn.after !== 'fail');
      }
      byModel.set(model.catalogId ?? model.name, outcomes);
    }
  }
  return byModel;
};

export const compareRuns = (before, after) => {
  const first = itemOutcomes(before);
  const second = itemOutcomes(after);
  return [...first.keys()]
    .filter((model) => second.has(model))
    .map((model) => ({
      model,
      ...compareBuilds(first.get(model), second.get(model)),
    }));
};

const main = () => {
  const [before, after, out] = process.argv.slice(2);
  if (!before || !after) {
    console.error('usage: node compare.mjs <before> <after> [out.json]');
    process.exit(2);
  }
  const result = compareRuns(loadJudgedRuns([before]), loadJudgedRuns([after]));
  for (const row of result) {
    const range = row.bootstrap
      ? `${row.bootstrap.meanDifference.toFixed(1)} points (95% ${row.bootstrap.low.toFixed(1)} to ${row.bootstrap.high.toFixed(1)}) on ${row.bootstrap.items} items`
      : 'no shared items';
    console.log(
      `${row.model}: ${range}, fell on ${row.onlyFirst}, rose on ${row.onlySecond}, McNemar p=${row.pValue.toFixed(3)}`
    );
  }
  if (out) fs.writeFileSync(out, JSON.stringify(result, null, 1));
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
