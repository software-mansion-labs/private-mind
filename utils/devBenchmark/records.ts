import { categoryScores, type CategoryId } from './categories';
import { modelScore } from './leaderboard';
import { isModelTested, runStatusOf } from './report';
import { gateScore, SCORE_VERSION, type JudgedTurn } from './score';
import { migrateDeviceKey, runDeviceKey } from './deviceKey';
import { catalogIdOf, MODEL_CATALOG_IDS, modelCatalogId } from './modelKeys';

export { deviceKeyOf, runDeviceKey } from './deviceKey';
import {
  LEGACY_SCENARIO_SET_VERSION,
  runScenarioSetVersion,
  SCENARIO_SET_VERSION,
} from './suite';
import type { BenchmarkRun } from './types';

export type CategoryPercents = Partial<Record<CategoryId, number>>;

export interface RunMeasures {
  score: number;
  categories: CategoryPercents;
  models: Record<string, number>;
  variants?: Record<string, number>;
}

export interface RecordSource {
  appVersion: string;
  build: string;
  at: string;
}

export interface RecordSources {
  categories: Partial<Record<CategoryId, RecordSource>>;
  models: Record<string, RecordSource>;
}

export interface DeviceRecord extends RunMeasures {
  appVersion: string;
  build: string;
  updatedAt: string;
  sources: RecordSources;
}

export interface RecordBook {
  scoreVersion: number;
  scenarioSetVersion: number;
  devices: Record<string, DeviceRecord>;
}

export interface RecordBreaks {
  deviceKey: string;
  firstReference: boolean;
  score: { previous: number; current: number } | null;
  categories: CategoryId[];
  models: string[];
}

export interface RunRecords {
  deviceKey: string;
  measures: RunMeasures;
  reference: DeviceRecord | null;
  broken: RecordBreaks | null;
}

const FULL_PERCENT = 100;

export const emptyRecordBook = (): RecordBook => ({
  scoreVersion: SCORE_VERSION,
  scenarioSetVersion: SCENARIO_SET_VERSION,
  devices: {},
});

export const isRecordEligible = (run: BenchmarkRun): boolean =>
  runScenarioSetVersion(run) === SCENARIO_SET_VERSION &&
  run.mode !== 'quick' &&
  run.mode !== 'standard' &&
  run.mode !== 'release' &&
  run.mode !== 'extended' &&
  runStatusOf(run) === 'finished';

const variantPercents = (
  categories: ReturnType<typeof categoryScores>
): Record<string, number> =>
  Object.fromEntries(
    categories.flatMap((category) =>
      (category.variants ?? []).map((variant) => [
        variant.id,
        Math.round(variant.percent),
      ])
    )
  );

export const runMeasures = (
  run: BenchmarkRun,
  judged?: JudgedTurn[]
): RunMeasures => {
  const categories = categoryScores(run, judged);
  const variants = variantPercents(categories);
  return {
    score: gateScore(run, judged).total,
    categories: Object.fromEntries(
      categories.map((category) => [category.id, Math.round(category.percent)])
    ),
    models: Object.fromEntries(
      run.models
        .filter((model) => isModelTested(model) && !model.loadError)
        .map((model) => [modelCatalogId(model), modelScore(run, model, judged)])
    ),
    ...(Object.keys(variants).length > 0 ? { variants } : {}),
  };
};

const sourceOf = (run: BenchmarkRun): RecordSource => ({
  appVersion: run.appVersion,
  build: run.build,
  at: run.finishedAt ?? run.startedAt,
});

const mergeSources = <Key extends string>(
  previousValues: Partial<Record<Key, number>>,
  previousSources: Partial<Record<Key, RecordSource>>,
  currentValues: Partial<Record<Key, number>>,
  source: RecordSource
): Partial<Record<Key, RecordSource>> => {
  const merged: Partial<Record<Key, RecordSource>> = { ...previousSources };
  for (const key of Object.keys(currentValues) as Key[]) {
    const before = previousValues[key];
    if (before === undefined || (currentValues[key] ?? 0) > before) {
      merged[key] = source;
    }
  }
  return merged;
};

const usableBook = (book: RecordBook): RecordBook =>
  book.scoreVersion === SCORE_VERSION &&
  book.scenarioSetVersion === SCENARIO_SET_VERSION
    ? book
    : emptyRecordBook();

export const recordFor = (
  book: RecordBook,
  run: BenchmarkRun
): DeviceRecord | null => usableBook(book).devices[runDeviceKey(run)] ?? null;

const higher = (previous: number | undefined, current: number): number =>
  previous === undefined ? current : Math.max(previous, current);

const raisedKeys = <Key extends string>(
  previous: Partial<Record<Key, number>>,
  current: Partial<Record<Key, number>>
): Key[] =>
  (Object.keys(current) as Key[]).filter((key) => {
    const before = previous[key];
    return before !== undefined && (current[key] ?? 0) > before;
  });

const mergeValues = <Key extends string>(
  previous: Partial<Record<Key, number>>,
  current: Partial<Record<Key, number>>
): Partial<Record<Key, number>> => {
  const merged: Partial<Record<Key, number>> = { ...previous };
  for (const key of Object.keys(current) as Key[]) {
    merged[key] = higher(previous[key], current[key] ?? 0);
  }
  return merged;
};

const breaksOf = (
  deviceKey: string,
  previous: DeviceRecord | undefined,
  measures: RunMeasures
): RecordBreaks => ({
  deviceKey,
  firstReference: !previous,
  score:
    previous && measures.score > previous.score
      ? { previous: previous.score, current: measures.score }
      : null,
  categories: previous
    ? raisedKeys(previous.categories, measures.categories)
    : [],
  models: previous ? raisedKeys(previous.models, measures.models) : [],
});

const hasBreaks = (breaks: RecordBreaks): boolean =>
  !!breaks.score || breaks.categories.length > 0 || breaks.models.length > 0;

export const applyRunToRecords = (
  book: RecordBook,
  run: BenchmarkRun
): {
  book: RecordBook;
  breaks: RecordBreaks | null;
  records: RunRecords | null;
} => {
  if (!isRecordEligible(run)) return { book, breaks: null, records: null };
  const base = usableBook(book);
  const deviceKey = runDeviceKey(run);
  const previous = base.devices[deviceKey];
  const measures = runMeasures(run);
  const breaks = breaksOf(deviceKey, previous, measures);
  const raised = breaks.firstReference || hasBreaks(breaks);
  const source = sourceOf(run);
  const next: DeviceRecord = {
    score: higher(previous?.score, measures.score),
    categories: mergeValues(previous?.categories ?? {}, measures.categories),
    models: mergeValues(previous?.models ?? {}, measures.models) as Record<
      string,
      number
    >,
    ...(previous?.variants || measures.variants
      ? {
          variants: mergeValues(
            previous?.variants ?? {},
            measures.variants ?? {}
          ) as Record<string, number>,
        }
      : {}),
    appVersion: raised ? source.appVersion : (previous?.appVersion ?? ''),
    build: raised ? source.build : (previous?.build ?? ''),
    updatedAt: raised ? source.at : (previous?.updatedAt ?? ''),
    sources: {
      categories: mergeSources(
        previous?.categories ?? {},
        previous?.sources?.categories ?? {},
        measures.categories,
        source
      ),
      models: mergeSources(
        previous?.models ?? {},
        previous?.sources?.models ?? {},
        measures.models,
        source
      ) as Record<string, RecordSource>,
    },
  };
  const reported = raised ? breaks : null;
  return {
    book: { ...base, devices: { ...base.devices, [deviceKey]: next } },
    breaks: reported,
    records: { deviceKey, measures, reference: next, broken: reported },
  };
};

const scoreWinner = (a: DeviceRecord, b: DeviceRecord): DeviceRecord => {
  if (b.score === a.score) return b.updatedAt < a.updatedAt ? b : a;
  return b.score > a.score ? b : a;
};

const sourceAt = (
  record: DeviceRecord,
  part: 'categories' | 'models',
  key: string
): string =>
  (record.sources?.[part] as Record<string, RecordSource> | undefined)?.[key]
    ?.at ?? record.updatedAt;

const winnerOf = (
  a: DeviceRecord,
  b: DeviceRecord,
  part: 'categories' | 'models',
  key: string
): DeviceRecord => {
  const left = (a[part] as Record<string, number>)[key];
  const right = (b[part] as Record<string, number>)[key];
  if (left === undefined) return b;
  if (right === undefined || left > right) return a;
  if (right > left) return b;
  return sourceAt(b, part, key) < sourceAt(a, part, key) ? b : a;
};

const pickSources = (
  a: DeviceRecord,
  b: DeviceRecord,
  part: 'categories' | 'models'
): Record<string, RecordSource> => {
  const picked: Record<string, RecordSource> = {};
  const keys = new Set([...Object.keys(a[part]), ...Object.keys(b[part])]);
  for (const key of keys) {
    const winner = winnerOf(a, b, part, key);
    const source = (
      winner.sources?.[part] as Record<string, RecordSource> | undefined
    )?.[key];
    if (source) picked[key] = source;
  }
  return picked;
};

export const mergeRecordBooks = (a: RecordBook, b: RecordBook): RecordBook => {
  const left = usableBook(a);
  const right = usableBook(b);
  const devices: Record<string, DeviceRecord> = { ...left.devices };
  for (const [key, incoming] of Object.entries(right.devices)) {
    const existing = devices[key];
    if (!existing) {
      devices[key] = incoming;
      continue;
    }
    const newer = scoreWinner(existing, incoming);
    devices[key] = {
      score: Math.max(existing.score, incoming.score),
      categories: mergeValues(existing.categories, incoming.categories),
      models: mergeValues(existing.models, incoming.models) as Record<
        string,
        number
      >,
      ...(existing.variants || incoming.variants
        ? {
            variants: mergeValues(
              existing.variants ?? {},
              incoming.variants ?? {}
            ) as Record<string, number>,
          }
        : {}),
      appVersion: newer.appVersion,
      build: newer.build,
      updatedAt: newer.updatedAt,
      sources: {
        categories: pickSources(existing, incoming, 'categories'),
        models: pickSources(existing, incoming, 'models') as Record<
          string,
          RecordSource
        >,
      },
    };
  }
  return {
    scoreVersion: SCORE_VERSION,
    scenarioSetVersion: SCENARIO_SET_VERSION,
    devices,
  };
};

export const bookFromRuns = (runs: BenchmarkRun[]): RecordBook =>
  [...runs]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .reduce(
      (book, run) => applyRunToRecords(book, run).book,
      emptyRecordBook()
    );

const isNumberMap = (value: unknown): value is Record<string, number> =>
  typeof value === 'object' &&
  value !== null &&
  Object.values(value).every((item) => typeof item === 'number');

const isDeviceRecord = (value: unknown): value is DeviceRecord => {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.score === 'number' &&
    isNumberMap(record.categories) &&
    isNumberMap(record.models)
  );
};

const migrateModelKey = (key: string): string =>
  key in MODEL_CATALOG_IDS ? catalogIdOf(key) : key;

const rekeyNumbers = (values: Record<string, number>): Record<string, number> =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [migrateModelKey(key), value])
  );

const rekeySources = (
  sources: Record<string, RecordSource> | undefined
): Record<string, RecordSource> =>
  Object.fromEntries(
    Object.entries(sources ?? {}).map(([key, value]) => [
      migrateModelKey(key),
      value,
    ])
  );

const rekeyDeviceRecord = (record: DeviceRecord): DeviceRecord => ({
  ...record,
  models: rekeyNumbers(record.models),
  sources: {
    categories: record.sources?.categories ?? {},
    models: rekeySources(record.sources?.models),
  },
});

export const migrateRecordBook = (book: RecordBook): RecordBook => ({
  ...book,
  devices: Object.fromEntries(
    Object.entries(book.devices).map(([key, record]) => [
      migrateDeviceKey(key),
      rekeyDeviceRecord(record),
    ])
  ),
});

export const parseRecordBook = (text: string): RecordBook | null => {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const source = parsed as Record<string, unknown>;
    const candidate = (source.records ?? source) as Record<string, unknown>;
    const devices = candidate.devices;
    if (
      typeof candidate.scoreVersion !== 'number' ||
      typeof devices !== 'object' ||
      devices === null ||
      !Object.values(devices).every(isDeviceRecord)
    ) {
      return null;
    }
    return migrateRecordBook({
      scoreVersion: candidate.scoreVersion,
      scenarioSetVersion:
        typeof candidate.scenarioSetVersion === 'number'
          ? candidate.scenarioSetVersion
          : LEGACY_SCENARIO_SET_VERSION,
      devices: devices as Record<string, DeviceRecord>,
    });
  } catch {
    return null;
  }
};

export const percentOfRecord = (
  value: number,
  record: number | undefined
): number | null =>
  record && record > 0 ? Math.round((FULL_PERCENT * value) / record) : null;
