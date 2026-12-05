import {
  applyRunToRecords,
  bookFromRuns,
  deviceKeyOf,
  emptyRecordBook,
  mergeRecordBooks,
  parseRecordBook,
  percentOfRecord,
  runDeviceKey,
} from '../utils/devBenchmark/records';
import { modelOf, runOf } from './helpers/benchmarkRuns';

const good = () => runOf({}, [modelOf('Model A'), modelOf('Model B')]);
const worse = () =>
  runOf(
    {
      startedAt: '2026-12-03T10:00:00.000Z',
      finishedAt: '2026-12-03T11:00:00.000Z',
    },
    [modelOf('Model A', ['web-topic-switch']), modelOf('Model B')]
  );

describe('benchmark records', () => {
  it('sets a first reference without calling it a record', () => {
    const { book, breaks } = applyRunToRecords(emptyRecordBook(), good());

    expect(breaks?.firstReference).toBe(true);
    expect(breaks?.score).toBeNull();
    expect(book.devices[runDeviceKey(good())]!.score).toBeGreaterThan(0);
  });

  it('raises the record and flags it when a finished run beats it', () => {
    const first = applyRunToRecords(emptyRecordBook(), worse());
    const second = applyRunToRecords(first.book, good());

    expect(second.breaks?.score).toEqual({
      previous: first.book.devices[runDeviceKey(good())]!.score,
      current: second.book.devices[runDeviceKey(good())]!.score,
    });
    expect(second.breaks?.categories).toContain('web');
    expect(second.breaks?.models).toContain('model-a');
  });

  it('keeps the best result and reports nothing when a run is worse', () => {
    const first = applyRunToRecords(emptyRecordBook(), good());
    const second = applyRunToRecords(first.book, worse());

    expect(second.breaks).toBeNull();
    expect(second.book.devices).toEqual(first.book.devices);
  });

  it('never updates from a quick or an unfinished run', () => {
    const quick = applyRunToRecords(emptyRecordBook(), {
      ...good(),
      mode: 'quick',
    });
    const stopped = applyRunToRecords(emptyRecordBook(), {
      ...good(),
      status: 'stopped',
      finishedAt: undefined,
    });

    expect(quick.book.devices).toEqual({});
    expect(stopped.book.devices).toEqual({});
    expect(quick.records).toBeNull();
  });

  it('keeps one record per device and apart for simulators and phones', () => {
    const phone = good();
    const simulator = { ...good(), simulator: true };
    const otherPhone = {
      ...good(),
      device: { ...good().device, name: 'Pixel 8' },
    };

    const book = bookFromRuns([phone, simulator, otherPhone]);

    expect(Object.keys(book.devices)).toEqual([
      'Pixel 9 · 12 GB · android',
      'Pixel 9 · 12 GB · android · simulator',
      'Pixel 8 · 12 GB · android',
    ]);
    expect(deviceKeyOf(phone.device, true)).toBe(
      'Pixel 9 · 12 GB · android · simulator'
    );
  });

  it('merges books by keeping the higher value of each entry', () => {
    const a = applyRunToRecords(emptyRecordBook(), good()).book;
    const b = applyRunToRecords(emptyRecordBook(), worse()).book;

    const merged = mergeRecordBooks(b, a);

    expect(merged.devices[runDeviceKey(good())]).toEqual(
      a.devices[runDeviceKey(good())]
    );
  });

  it('round-trips through the copied JSON and rejects anything else', () => {
    const book = applyRunToRecords(emptyRecordBook(), good()).book;

    expect(parseRecordBook(JSON.stringify(book))).toEqual(book);
    expect(parseRecordBook(JSON.stringify({ records: book }))).toEqual(book);
    expect(parseRecordBook('nope')).toBeNull();
    expect(parseRecordBook('{"devices":3}')).toBeNull();
  });

  it('drops a book written with another score formula', () => {
    const book = applyRunToRecords(emptyRecordBook(), good()).book;
    const outdated = { ...book, scoreVersion: book.scoreVersion + 1 };

    const { breaks } = applyRunToRecords(outdated, good());

    expect(breaks?.firstReference).toBe(true);
  });

  it('expresses a value as a percentage of its record', () => {
    expect(percentOfRecord(45, 90)).toBe(50);
    expect(percentOfRecord(45, undefined)).toBeNull();
  });

  it('stores which version, build and date set the score, each category and each model', () => {
    const early = applyRunToRecords(emptyRecordBook(), {
      ...worse(),
      appVersion: '1.4.2',
      build: '4',
    });
    const later = applyRunToRecords(early.book, {
      ...good(),
      appVersion: '1.4.3',
      build: '9',
    });

    const record = later.book.devices[runDeviceKey(good())]!;

    expect(record).toMatchObject({
      appVersion: '1.4.3',
      build: '9',
      updatedAt: good().finishedAt,
    });
    expect(record.sources.categories.web).toMatchObject({
      appVersion: '1.4.3',
      build: '9',
    });
    expect(record.sources.categories.instructions).toMatchObject({
      appVersion: '1.4.2',
      build: '4',
    });
    expect(record.sources.models['model-a']!.build).toBe('9');
  });
});

describe('records across score and scenario versions', () => {
  const legacyText = JSON.stringify({
    scoreVersion: 1,
    devices: {
      'Pixel 9 · 12 GB (android)': {
        score: 70,
        categories: { web: 80 },
        models: { 'Qwen 2.5 - 0.5B': 70 },
        sources: {
          categories: {},
          models: {
            'Qwen 2.5 - 0.5B': { appVersion: '1.4.1', build: '4', at: 'x' },
          },
        },
        appVersion: '1.4.1',
        build: '4',
        updatedAt: 'x',
      },
    },
  });

  it('re-keys a stored book by device key and catalog model id when it loads', () => {
    const book = parseRecordBook(legacyText)!;

    expect(Object.keys(book.devices)).toEqual(['Pixel 9 · 12 GB · android']);
    const record = book.devices['Pixel 9 · 12 GB · android']!;
    expect(record.models).toEqual({ 'qwen2.5-0.5b': 70 });
    expect(record.sources.models['qwen2.5-0.5b']?.build).toBe('4');
    expect(book.scenarioSetVersion).toBe(1);
  });

  it('never mixes a score v1 book into a score v3 record', () => {
    const legacy = parseRecordBook(legacyText)!;

    const { book } = applyRunToRecords(legacy, good());

    expect(book.scoreVersion).toBe(3);
    expect(Object.keys(book.devices)).toEqual([runDeviceKey(good())]);
    expect(book.devices[runDeviceKey(good())]!.score).toBeGreaterThan(0);
  });

  it('does not let a run of another scenario set version set a record', () => {
    const old = { ...good(), scenarioSetVersion: 1 };

    expect(applyRunToRecords(emptyRecordBook(), old).book.devices).toEqual({});
  });

  it('keys the models of a record by catalog id', () => {
    const { book } = applyRunToRecords(emptyRecordBook(), good());

    expect(Object.keys(book.devices[runDeviceKey(good())]!.models)).toEqual([
      'model-a',
      'model-b',
    ]);
  });
});
