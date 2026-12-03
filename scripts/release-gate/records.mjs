import fs from 'node:fs';
import path from 'node:path';
import { ROOT, deviceKey } from './known.mjs';

export const RECORDS_FILE = path.join(
  ROOT,
  'scripts/release-gate/records.json'
);

const higher = (previous, current) =>
  previous === undefined ? current : Math.max(previous, current);

const raiseMap = (
  previous = {},
  previousSources = {},
  current = {},
  { label, device, raised, source }
) => {
  const values = { ...previous };
  const sources = { ...previousSources };
  for (const [name, value] of Object.entries(current)) {
    if (previous[name] !== undefined && value > previous[name]) {
      raised.push({
        device,
        what: `${label} ${name}`,
        previous: previous[name],
        current: value,
      });
    }
    if (previous[name] === undefined || value > previous[name]) {
      sources[name] = source;
    }
    values[name] = higher(previous[name], value);
  }
  return { values, sources };
};

export const isRecordRun = (run) =>
  run.status === 'finished' && run.mode === 'full' && !!run.measures;

export const raiseRecords = (book, runs) => {
  const raised = [];
  const devices = { ...(book.devices ?? {}) };
  let scoreVersion = book.scoreVersion;
  for (const run of runs.filter(isRecordRun)) {
    const version = run.score?.scoreVersion ?? scoreVersion;
    if (scoreVersion !== undefined && version !== scoreVersion) continue;
    scoreVersion = version;
    const key = deviceKey(run);
    const previous = devices[key];
    const { measures } = run;
    if (previous && measures.score > previous.score) {
      raised.push({
        device: key,
        what: 'score',
        previous: previous.score,
        current: measures.score,
      });
    }
    const improved = !previous || measures.score > previous.score;
    const source = {
      appVersion: run.appVersion,
      build: run.build,
      at: new Date().toISOString(),
    };
    const categories = raiseMap(
      previous?.categories,
      previous?.sources?.categories,
      measures.categories,
      { label: 'category', device: key, raised, source }
    );
    const models = raiseMap(
      previous?.models,
      previous?.sources?.models,
      measures.models,
      { label: 'model', device: key, raised, source }
    );
    devices[key] = {
      score: higher(previous?.score, measures.score),
      categories: categories.values,
      models: models.values,
      appVersion: improved ? source.appVersion : previous.appVersion,
      build: improved ? source.build : previous.build,
      updatedAt: improved ? source.at : previous.updatedAt,
      sources: { categories: categories.sources, models: models.sources },
    };
  }
  return { book: { scoreVersion: scoreVersion ?? 1, devices }, raised };
};

export const loadRecords = (file = RECORDS_FILE) =>
  fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { scoreVersion: 1, devices: {} };

export const updateRecords = (judgedFile, recordsFile = RECORDS_FILE) => {
  const { runs } = JSON.parse(fs.readFileSync(judgedFile, 'utf8'));
  const { book, raised } = raiseRecords(loadRecords(recordsFile), runs);
  fs.writeFileSync(recordsFile, `${JSON.stringify(book, null, 2)}\n`);
  return raised;
};
