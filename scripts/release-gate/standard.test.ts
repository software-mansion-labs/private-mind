import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const GATE_DIR = __dirname;

const SUITES = [
  { id: 'gsm8k', title: 'GSM8K-style math', scenario: 'std-gsm8k', chance: 0 },
  {
    id: 'mmlu',
    title: 'MMLU-style knowledge',
    scenario: 'std-mmlu',
    chance: 0.25,
  },
  {
    id: 'needle',
    title: 'Needle in a haystack',
    scenario: 'std-needle',
    chance: 0,
  },
];

interface StandardTurn {
  suite: string;
  index: number;
  after?: 'pass' | 'fail';
  checks?: string[];
  skipped?: boolean;
}

const standardTurn = ({
  suite,
  index,
  after = 'pass',
  checks = [],
  skipped = false,
}: StandardTurn) => ({
  suite,
  scenario: `std-${suite}`,
  item: `${suite}-item-${index}`,
  index,
  skipped,
  ...(skipped ? {} : { after, afterChecks: after === 'fail' ? checks : [] }),
});

const runOf = (
  standardTurns: ReturnType<typeof standardTurn>[],
  seed = 1016
) => ({
  label: 'Pixel 8',
  simulator: false,
  appVersion: '1.4.3',
  build: '1',
  mode: 'standard',
  device: { name: 'Pixel 8', ramGB: 8, platform: 'android' },
  seed,
  score: null,
  standardSuites: SUITES,
  models: [
    {
      name: 'llama',
      loadError: null,
      loadMs: 1000,
      testTokPerS: 10,
      chatTokPerS: null,
      peakMemoryBytes: 1,
      turns: [],
      standardTurns,
    },
  ],
});

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'standard-gate-test-'));

const write = (name: string, value: unknown) => {
  const file = path.join(workDir, name);
  fs.writeFileSync(file, JSON.stringify(value));
  return file;
};

const report = (
  current: unknown[],
  baseline?: unknown[],
  known: unknown[] = []
) => {
  const out = path.join(workDir, 'release-gate.md');
  const result = spawnSync(
    'node',
    [
      path.join(GATE_DIR, 'report.mjs'),
      `--current=${write('current.json', { runs: current })}`,
      ...(baseline
        ? [`--baseline=${write('baseline.json', { runs: baseline })}`]
        : []),
      `--known=${write('known.json', known)}`,
      `--out=${out}`,
    ],
    { encoding: 'utf8' }
  );
  return { status: result.status, markdown: fs.readFileSync(out, 'utf8') };
};

const turns = (suite: string, outcomes: Array<'pass' | 'fail'>) =>
  outcomes.map((after, index) => standardTurn({ suite, index, after }));

describe('the Standard suites table of the release gate report', () => {
  const current = () =>
    runOf([
      ...turns('gsm8k', ['pass', 'pass', 'fail', 'fail']),
      ...turns('mmlu', ['pass', 'pass', 'pass', 'fail']),
      ...turns('needle', ['pass', 'fail']),
      standardTurn({ suite: 'needle', index: 2, skipped: true }),
    ]);

  it('shows the accuracy per suite and model with the guessing baseline', () => {
    const { markdown } = report([current()]);

    expect(markdown).toContain('## Standard suites');
    expect(markdown).toContain('### Pixel 8 · 8 GB (android)');
    expect(markdown).toContain(
      '| Model | GSM8K-style math | MMLU-style knowledge | Needle in a haystack | Standard score |'
    );
    expect(markdown).toContain(
      '| llama | 50.0% (2/4) | 75.0% (3/4) | 50.0% (1/2, 1 skipped) | 58.3% |'
    );
    expect(markdown).toContain('| Random guess | – | 25.0% | – | |');
  });

  it('pools the seeds of one device', () => {
    const second = runOf(
      turns('gsm8k', ['pass', 'pass', 'pass', 'pass']),
      2016
    );

    const { markdown } = report([current(), second]);

    expect(markdown).toContain('75.0% (6/8)');
  });

  it('shows the change against a baseline that ran the suites too', () => {
    const baseline = runOf(turns('gsm8k', ['pass', 'fail', 'fail', 'fail']));

    const { markdown } = report([current()], [baseline]);

    expect(markdown).toContain('50.0% (+25.0) (2/4)');
  });

  it('never changes the verdict, however many answers are wrong', () => {
    const allWrong = runOf(turns('gsm8k', ['fail', 'fail', 'fail', 'fail']));

    const { status, markdown } = report([allWrong], [current()]);

    expect(status).toBe(0);
    expect(markdown).toContain('**PASS**');
    expect(markdown).toContain('(0/4)');
  });

  it('prints no section for a run without standard suites', () => {
    const plain = { ...runOf([]), standardSuites: undefined };

    expect(report([plain]).markdown).not.toContain('## Standard suites');
  });
});

describe('known failures of the standard suites', () => {
  const tagFrom = (baseline: unknown[], extraArgs: string[]) => {
    const target = path.join(workDir, 'generated.json');
    fs.rmSync(target, { force: true });
    const result = spawnSync(
      'node',
      [
        path.join(GATE_DIR, 'run.mjs'),
        '--tag-known-failures',
        `--baseline-judged=${write('baseline-judged.json', { runs: baseline })}`,
        '--since=1.4.3',
        `--known=${target}`,
        ...extraArgs,
      ],
      { encoding: 'utf8' }
    );
    return {
      status: result.status,
      tags: JSON.parse(fs.readFileSync(target, 'utf8')),
    };
  };

  const wrong = (suite: string, index: number) =>
    standardTurn({ suite, index, after: 'fail', checks: ['wrong-answer'] });

  it('leaves them out of a refresh unless asked', () => {
    const { tags } = tagFrom([runOf([wrong('gsm8k', 2)])], []);

    expect(tags).toEqual([]);
  });

  it('keys an entry by suite and item when asked', () => {
    const { status, tags } = tagFrom(
      [
        runOf([
          wrong('gsm8k', 2),
          standardTurn({ suite: 'needle', index: 1, skipped: true }),
        ]),
      ],
      ['--include-standard']
    );

    expect(status).toBe(0);
    expect(tags).toEqual([
      {
        device: 'Pixel 8 · 8 GB (android)',
        model: 'llama',
        scenario: 'std-gsm8k',
        turn: 3,
        check: 'wrong-answer',
        suite: 'gsm8k',
        item: 'gsm8k-item-2',
        since: '1.4.3',
      },
    ]);
  });

  const tag = {
    device: 'Pixel 8 · 8 GB (android)',
    model: 'llama',
    scenario: 'std-gsm8k',
    turn: 3,
    check: 'wrong-answer',
    suite: 'gsm8k',
    item: 'gsm8k-item-2',
    since: '1.4.3',
  };

  it('counts a tagged item that is still wrong as known and a new wrong item as worse, without failing the gate', () => {
    const baseline = runOf([
      wrong('gsm8k', 2),
      ...turns('gsm8k', ['pass', 'pass']),
    ]);
    const current = runOf([
      wrong('gsm8k', 2),
      standardTurn({
        suite: 'gsm8k',
        index: 0,
        after: 'fail',
        checks: ['wrong-answer'],
      }),
      standardTurn({ suite: 'gsm8k', index: 1 }),
    ]);

    const { status, markdown } = report([current], [baseline], [tag]);

    expect(status).toBe(0);
    expect(markdown).toContain('## Standard suite changes');
    expect(markdown).toContain('| Pixel 8 · 8 GB (android) | 1 | 0 | 1 | 0 |');
  });

  it('reports a tagged item that is right now as fixed', () => {
    const baseline = runOf([wrong('gsm8k', 2)]);
    const current = runOf([standardTurn({ suite: 'gsm8k', index: 2 })]);

    const { markdown } = report([current], [baseline], [tag]);

    expect(markdown).toContain('| Pixel 8 · 8 GB (android) | 0 | 1 | 0 | 0 |');
  });

  it('does not match a tag of another item of the same suite', () => {
    const baseline = runOf([standardTurn({ suite: 'gsm8k', index: 2 })]);
    const current = runOf([wrong('gsm8k', 2)]);
    const other = { ...tag, item: 'gsm8k-item-9' };

    const { markdown } = report([current], [baseline], [other]);

    expect(markdown).toContain('| Pixel 8 · 8 GB (android) | 1 | 0 | 0 | 0 |');
  });
});
