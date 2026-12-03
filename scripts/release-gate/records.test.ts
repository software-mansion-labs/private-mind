import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const RUN_MJS = path.join(__dirname, 'run.mjs');
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-records-test-'));

const judgedRun = (
  score: number,
  overrides: Record<string, unknown> = {},
  categories: Record<string, number> = { web: 80 }
) => ({
  label: 'Pixel 8',
  simulator: false,
  appVersion: '1.4.3',
  build: '1',
  status: 'finished',
  mode: 'full',
  device: { name: 'Pixel 8', ramGB: 8, platform: 'android' },
  scoreVersion: 2,
  scenarioSetVersion: 2,
  score: { scoreVersion: 2, total: score },
  measures: { score, categories, models: { Llama: score } },
  models: [],
  ...overrides,
});

const update = (runs: unknown[], existing?: unknown, catalog?: unknown) => {
  const judged = path.join(workDir, 'judged.json');
  const records = path.join(workDir, 'records.json');
  fs.writeFileSync(judged, JSON.stringify({ runs, catalog }));
  fs.rmSync(records, { force: true });
  if (existing) fs.writeFileSync(records, JSON.stringify(existing));
  const result = spawnSync(
    'node',
    [RUN_MJS, '--update-records', `--judged=${judged}`, `--records=${records}`],
    { encoding: 'utf8' }
  );
  return {
    result,
    book: JSON.parse(fs.readFileSync(records, 'utf8')),
  };
};

describe('release gate records', () => {
  it('ships an empty committed records file', () => {
    const committed = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'records.json'), 'utf8')
    );

    expect(committed.devices).toEqual({});
    expect(committed).toMatchObject({ scoreVersion: 2, scenarioSetVersion: 2 });
  });

  it('re-keys a legacy record book by device key and catalog model id', () => {
    const legacy = {
      scoreVersion: 2,
      devices: {
        'Pixel 8 · 7.5 GB (android)': {
          score: 70,
          categories: { web: 80 },
          models: { 'Qwen 2.5 - 0.5B': 70 },
          sources: {
            categories: {},
            models: { 'Qwen 2.5 - 0.5B': { build: '1' } },
          },
        },
      },
    };
    const catalog = {
      scenarioSetVersion: 2,
      scoreVersion: 2,
      models: { 'Qwen 2.5 - 0.5B': 'qwen2.5-0.5b' },
    };

    const { book } = update([], legacy, catalog);

    expect(Object.keys(book.devices)).toEqual(['Pixel 8 · 8 GB · android']);
    expect(book.devices['Pixel 8 · 8 GB · android'].models).toEqual({
      'qwen2.5-0.5b': 70,
    });
    expect(
      book.devices['Pixel 8 · 8 GB · android'].sources.models['qwen2.5-0.5b']
    ).toEqual({ build: '1' });
  });

  it('refuses a run of another score version instead of mixing it into the records', () => {
    const existing = update([judgedRun(70)]).book;

    const mixed = update(
      [
        judgedRun(95, {
          scoreVersion: 1,
          score: { scoreVersion: 1, total: 95 },
        }),
      ],
      existing
    );

    expect(mixed.result.stdout).toContain('refused a run');
    expect(mixed.book.devices['Pixel 8 · 8 GB · android'].score).toBe(70);
  });

  it('refuses a run of another scenario set version', () => {
    const existing = update([judgedRun(70)]).book;

    const mixed = update([judgedRun(95, { scenarioSetVersion: 1 })], existing);

    expect(mixed.result.stdout).toContain('refused a run');
    expect(mixed.book.devices['Pixel 8 · 8 GB · android'].score).toBe(70);
  });

  it('records the first finished full run of a device', () => {
    const { book } = update([judgedRun(70)]);

    expect(book.devices['Pixel 8 · 8 GB · android']).toMatchObject({
      score: 70,
      categories: { web: 80 },
      models: { Llama: 70 },
    });
  });

  it('raises a record only when a run beats it and keeps the best otherwise', () => {
    const existing = update([judgedRun(70)]).book;

    const better = update([judgedRun(75, {}, { web: 90 })], existing);
    const worse = update([judgedRun(60, {}, { web: 50 })], better.book);

    expect(better.result.stdout).toContain('score 70 -> 75');
    expect(better.result.stdout).toContain('category web 80 -> 90');
    expect(worse.book.devices['Pixel 8 · 8 GB · android']).toMatchObject({
      score: 75,
      categories: { web: 90 },
    });
    expect(worse.result.stdout).toContain('0 records raised');
  });

  it('stores the version, build and date of the run that set each record', () => {
    const first = update([judgedRun(70)]).book;
    const second = update(
      [judgedRun(75, { appVersion: '1.4.4', build: '9' }, { web: 90 })],
      first
    ).book;

    const record = second.devices['Pixel 8 · 8 GB · android'];
    expect(record).toMatchObject({ appVersion: '1.4.4', build: '9' });
    expect(record.updatedAt).toBeTruthy();
    expect(record.sources.categories.web).toMatchObject({
      appVersion: '1.4.4',
      build: '9',
    });
    expect(record.sources.models.Llama.appVersion).toBe('1.4.4');
  });

  it('ignores quick, unfinished and simulator runs for a phone record', () => {
    const { book } = update([
      judgedRun(99, { mode: 'quick' }),
      judgedRun(99, { status: 'stopped' }),
      judgedRun(88, { simulator: true }),
    ]);

    expect(Object.keys(book.devices)).toEqual([
      'Pixel 8 · 8 GB · android · simulator',
    ]);
  });
});
