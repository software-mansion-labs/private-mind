import fs from 'node:fs';
import path from 'node:path';
import { ROOT, deviceKey, migrateDeviceKey } from './known.mjs';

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

const rekey = (values = {}, catalog) =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      catalog?.models?.[name] ?? name,
      value,
    ])
  );

const rekeyDevice = (record, catalog) => ({
  ...record,
  models: rekey(record.models, catalog),
  sources: {
    ...(record.sources ?? {}),
    models: rekey(record.sources?.models, catalog),
  },
});

export const migrateRecords = (book, catalog) => ({
  ...book,
  scenarioSetVersion: book.scenarioSetVersion ?? 1,
  devices: Object.fromEntries(
    Object.entries(book.devices ?? {}).map(([key, record]) => [
      migrateDeviceKey(key),
      rekeyDevice(record, catalog),
    ])
  ),
});

export const raiseRecords = (rawBook, runs, catalog) => {
  const book = migrateRecords(rawBook, catalog);
  const raised = [];
  const refused = [];
  const devices = { ...(book.devices ?? {}) };
  const isFresh = Object.keys(devices).length === 0;
  let scoreVersion = isFresh ? undefined : book.scoreVersion;
  let scenarioSetVersion = isFresh ? undefined : book.scenarioSetVersion;
  for (const run of runs.filter(isRecordRun)) {
    const version = run.score?.scoreVersion ?? scoreVersion;
    const setVersion = run.scenarioSetVersion ?? 1;
    const mixes =
      (scoreVersion !== undefined && version !== scoreVersion) ||
      (scenarioSetVersion !== undefined && setVersion !== scenarioSetVersion) ||
      (catalog && setVersion !== catalog.scenarioSetVersion);
    if (mixes) {
      refused.push({
        device: deviceKey(run),
        scoreVersion: version,
        scenarioSetVersion: setVersion,
      });
      continue;
    }
    scoreVersion = version;
    scenarioSetVersion = setVersion;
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
  return {
    book: {
      scoreVersion: scoreVersion ?? catalog?.scoreVersion ?? 2,
      scenarioSetVersion:
        scenarioSetVersion ?? catalog?.scenarioSetVersion ?? 1,
      devices,
    },
    raised,
    refused,
  };
};

export const loadRecords = (file = RECORDS_FILE) =>
  fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { scoreVersion: 2, scenarioSetVersion: 2, devices: {} };

export const updateRecords = (judgedFile, recordsFile = RECORDS_FILE) => {
  const { runs, catalog } = JSON.parse(fs.readFileSync(judgedFile, 'utf8'));
  const { book, raised, refused } = raiseRecords(
    loadRecords(recordsFile),
    runs,
    catalog
  );
  fs.writeFileSync(recordsFile, `${JSON.stringify(book, null, 2)}\n`);
  return { raised, refused };
};
