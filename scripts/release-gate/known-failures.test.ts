import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const GATE_DIR = __dirname;

interface FixtureTurn {
  scenario?: string;
  index?: number;
  after?: 'pass' | 'warn' | 'fail';
  checks?: string[];
}

const turn = ({
  scenario = 'chat',
  index = 0,
  after = 'pass',
  checks = [],
}: FixtureTurn) => ({
  scenario,
  index,
  language: 'en',
  first: after,
  after,
  checks,
  afterChecks: checks,
  ttftMs: 100,
});

const runOf = (
  turns: ReturnType<typeof turn>[],
  device = 'Pixel 8',
  model = 'llama'
) => ({
  label: device,
  simulator: false,
  appVersion: '1.4.3',
  build: '1',
  device: { name: device, ramGB: 8, platform: 'android' },
  seed: 1016,
  models: [
    {
      name: model,
      loadError: null,
      loadMs: 1000,
      testTokPerS: 10,
      chatTokPerS: 10,
      peakMemoryBytes: 1,
      turns,
    },
  ],
});

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'known-failures-test-'));

const write = (name: string, value: unknown) => {
  const file = path.join(workDir, name);
  fs.writeFileSync(file, JSON.stringify(value));
  return file;
};

const gate = (
  current: unknown[],
  baseline: unknown[],
  known: unknown[],
  catalog?: unknown
) => {
  const out = path.join(workDir, 'release-gate.md');
  const result = spawnSync(
    'node',
    [
      path.join(GATE_DIR, 'report.mjs'),
      `--current=${write('current.json', { runs: current, catalog })}`,
      `--baseline=${write('baseline.json', { runs: baseline })}`,
      `--known=${write('known.json', known)}`,
      `--out=${out}`,
    ],
    { encoding: 'utf8' }
  );
  return { status: result.status, markdown: fs.readFileSync(out, 'utf8') };
};

const tag = (extra: Record<string, unknown> = {}) => ({
  device: 'Pixel 8 · 8 GB (android)',
  model: 'llama',
  scenario: 'chat',
  turn: 1,
  check: 'answers-question',
  since: '1.4.2',
  ...extra,
});

const failing = (checks = ['answers-question']) =>
  turn({ after: 'fail', checks });

describe('release gate against known failures', () => {
  it('counts a tagged failure that still fails as known and passes', () => {
    const { status, markdown } = gate(
      [runOf([failing()])],
      [runOf([failing()])],
      [tag()]
    );
    expect(status).toBe(0);
    expect(markdown).toContain('| Pixel 8 · 8 GB · android | 0 | 0 | 1 | 0 |');
    expect(markdown).toContain('1: answers-question');
  });

  it('reports a tagged check that passes now as fixed', () => {
    const { status, markdown } = gate(
      [runOf([turn({})])],
      [runOf([failing()])],
      [tag()]
    );
    expect(status).toBe(0);
    expect(markdown).toContain('| Pixel 8 · 8 GB · android | 0 | 1 | 0 | 0 |');
    expect(markdown).toContain('remove these tags');
    expect(markdown).toContain('known since 1.4.2');
  });

  it('fails the gate on a failure that is not tagged', () => {
    const { status, markdown } = gate(
      [runOf([failing(['no-repetition'])])],
      [runOf([turn({})])],
      [tag()]
    );
    expect(status).toBe(1);
    expect(markdown).toContain('**FAIL**');
    expect(markdown).toContain('1 regression(s)');
    expect(markdown).toContain('no-repetition');
  });

  it('does not forgive a second check failing on a tagged turn', () => {
    const { status } = gate(
      [runOf([failing(['answers-question', 'no-repetition'])])],
      [runOf([failing()])],
      [tag()]
    );
    expect(status).toBe(1);
  });

  it('treats a turn that passed after retry as not failing', () => {
    const { status, markdown } = gate(
      [runOf([turn({ after: 'warn', checks: ['answers-question'] })])],
      [runOf([turn({})])],
      []
    );
    expect(status).toBe(0);
    expect(markdown).toContain('| Pixel 8 · 8 GB · android | 0 | 0 | 0 | 0 |');
  });

  it('applies a device-specific tag to that device only', () => {
    const baseline = [
      runOf([failing()], 'Pixel 8'),
      runOf([failing()], 'Galaxy S20'),
    ];
    const current = [
      runOf([failing()], 'Pixel 8'),
      runOf([failing()], 'Galaxy S20'),
    ];
    const { status, markdown } = gate(current, baseline, [tag()]);
    expect(status).toBe(1);
    expect(markdown).toContain('| Pixel 8 · 8 GB · android | 0 | 0 | 1 | 0 |');
    expect(markdown).toContain(
      '| Galaxy S20 · 8 GB · android | 1 | 0 | 0 | 0 |'
    );
  });

  it('does not share a tag between a simulator and a phone of the same name', () => {
    const phone = runOf([failing()], 'iPhone 17');
    const simulator = { ...runOf([failing()], 'iPhone 17'), simulator: true };
    const { status, markdown } = gate(
      [phone, simulator],
      [phone, simulator],
      [tag({ device: 'iPhone 17 · 8 GB (android)' })]
    );
    expect(status).toBe(1);
    expect(markdown).toContain(
      '| iPhone 17 · 8 GB · android | 0 | 0 | 1 | 0 |'
    );
    expect(markdown).toContain(
      '| iPhone 17 · 8 GB · android · simulator | 1 | 0 | 0 | 0 |'
    );
  });

  it('applies a tag without a device to every device', () => {
    const current = [
      runOf([failing()], 'Pixel 8'),
      runOf([failing()], 'Galaxy S20'),
    ];
    const { status } = gate(current, current, [tag({ device: undefined })]);
    expect(status).toBe(0);
  });

  it('keeps a failing turn the baseline never ran out of the verdict', () => {
    const { status, markdown } = gate(
      [
        runOf(
          [turn({}), failing(['answers-question'])].map((t, i) => ({
            ...t,
            index: i,
          }))
        ),
      ],
      [runOf([turn({})])],
      []
    );
    expect(status).toBe(0);
    expect(markdown).toContain('| Pixel 8 · 8 GB · android | 0 | 0 | 0 | 1 |');
  });

  it('still fails when a model that loaded in the baseline no longer loads', () => {
    const broken = runOf([]);
    (broken.models[0] as { loadError: string | null }).loadError =
      'out of memory';
    const { status, markdown } = gate([broken], [runOf([turn({})])], []);
    expect(status).toBe(1);
    expect(markdown).toContain('no longer loads');
  });
});

describe('tagging known failures from a baseline', () => {
  const tagFrom = (baseline: unknown[], previous?: unknown[]) => {
    const target = path.join(workDir, 'generated.json');
    fs.rmSync(target, { force: true });
    if (previous) fs.writeFileSync(target, JSON.stringify(previous));
    const result = spawnSync(
      'node',
      [
        path.join(GATE_DIR, 'run.mjs'),
        '--tag-known-failures',
        `--baseline-judged=${write('baseline-judged.json', { runs: baseline })}`,
        '--since=1.4.2',
        `--known=${target}`,
      ],
      { encoding: 'utf8' }
    );
    return {
      status: result.status,
      tags: JSON.parse(fs.readFileSync(target, 'utf8')),
    };
  };

  it('writes every check that fails after retry, one entry per turn and check', () => {
    const { status, tags } = tagFrom([
      runOf([
        failing(['answers-question', 'no-repetition']),
        { ...turn({ after: 'warn', checks: ['language'] }), index: 1 },
        { ...failing(['language']), scenario: 'rag', index: 2 },
      ]),
      runOf([failing(['answers-question'])], 'Galaxy S20'),
    ]);
    expect(status).toBe(0);
    expect(tags).toEqual([
      {
        device: 'Galaxy S20 · 8 GB · android',
        model: 'llama',
        turnId: 'chat#1',
        check: 'answers-question',
        since: '1.4.2',
      },
      {
        device: 'Pixel 8 · 8 GB · android',
        model: 'llama',
        turnId: 'chat#1',
        check: 'answers-question',
        since: '1.4.2',
      },
      {
        device: 'Pixel 8 · 8 GB · android',
        model: 'llama',
        turnId: 'chat#1',
        check: 'no-repetition',
        since: '1.4.2',
      },
      {
        device: 'Pixel 8 · 8 GB · android',
        model: 'llama',
        turnId: 'rag#3',
        check: 'language',
        since: '1.4.2',
      },
    ]);
  });

  it('keeps the note and the original since of an entry that still fails', () => {
    const { tags } = tagFrom(
      [runOf([failing()])],
      [tag({ since: '1.3.0', note: 'model never answers this' })]
    );
    expect(tags).toEqual([
      {
        device: 'Pixel 8 · 8 GB · android',
        model: 'llama',
        turnId: 'chat#1',
        check: 'answers-question',
        since: '1.3.0',
        note: 'model never answers this',
      },
    ]);
  });

  it('drops an entry that no longer fails on the new baseline', () => {
    const { tags } = tagFrom([runOf([turn({})])], [tag()]);
    expect(tags).toEqual([]);
  });
});

describe('wide variants in the release gate', () => {
  const variantTurn = (
    variant: string,
    after: 'pass' | 'fail',
    ttftMs = 200
  ) => ({
    variant,
    scenario: 'chat',
    index: 0,
    after,
    afterChecks: after === 'fail' ? ['answers-question'] : [],
    ttftMs,
  });

  const wideRun = (variantTurns: ReturnType<typeof variantTurn>[]) => {
    const run = runOf([turn({})]);
    return {
      ...run,
      models: [
        {
          ...run.models[0]!,
          turns: [turn({ scenario: 'web-topic-switch' })],
          variantTurns,
          variantPeakMemory: { 'ctx:max': 3 * 1024 ** 3 },
        },
      ],
    };
  };

  it('prints a table of variants with pass rate, TTFT and peak memory and leaves the verdict alone', () => {
    const current = wideRun([
      variantTurn('ctx:low', 'pass', 100),
      variantTurn('ctx:max', 'fail', 900),
      variantTurn('ctx:max', 'pass', 700),
    ]);

    const { status, markdown } = gate([current], [runOf([turn({})])], []);

    expect(status).toBe(0);
    expect(markdown).toContain('## Wide variants');
    expect(markdown).toContain(
      '| Pixel 8 · 8 GB · android | ctx:low | 100.0% (1/1) | 100 ms |'
    );
    expect(markdown).toContain(
      '| Pixel 8 · 8 GB · android | ctx:max | 50.0% (1/2) | 800 ms | 3.00 GB |'
    );
  });

  it('leaves the section out of a report without variants', () => {
    const { markdown } = gate([runOf([turn({})])], [runOf([turn({})])], []);

    expect(markdown).not.toContain('Wide variants');
  });

  it('keeps a failing variant turn from fixing or breaking the base tags', () => {
    const { status, markdown } = gate(
      [wideRun([variantTurn('ctx:low', 'fail')])],
      [runOf([turn({})])],
      []
    );

    expect(status).toBe(0);
    expect(markdown).toContain('| Pixel 8 · 8 GB · android | 0 | 0 | 0 | 0 |');
  });

  it('writes a variant failure as its own tag, apart from the same turn in the base set', () => {
    const target = path.join(workDir, 'variant-tags.json');
    fs.rmSync(target, { force: true });
    const baseline = {
      ...wideRun([variantTurn('ctx:max', 'fail')]),
      models: [
        {
          ...wideRun([variantTurn('ctx:max', 'fail')]).models[0]!,
          turns: [failing()],
        },
      ],
    };

    spawnSync(
      'node',
      [
        path.join(GATE_DIR, 'run.mjs'),
        '--tag-known-failures',
        `--baseline-judged=${write('wide-baseline.json', { runs: [baseline] })}`,
        '--since=1.4.3',
        `--known=${target}`,
      ],
      { encoding: 'utf8' }
    );

    const tags = JSON.parse(fs.readFileSync(target, 'utf8'));
    expect(tags.map((entry: { variant?: string }) => entry.variant)).toEqual([
      undefined,
      'ctx:max',
    ]);
  });
});

describe('keys that survive a rename and a reorder', () => {
  const catalog = {
    scenarios: { chat: { turnIds: ['chat.first', 'chat.second'] } },
    models: { llama: 'llama3.2-1b' },
  };
  const keyed = (turns: ReturnType<typeof turn>[]) => {
    const run = runOf(turns);
    return {
      ...run,
      deviceKey: 'tokay · 8 GB · android',
      models: run.models.map((model) => ({
        ...model,
        catalogId: 'llama3.2-1b',
        name: 'LLaMA 3.2 - 1B',
        turns: model.turns.map((item) => ({
          ...item,
          turnId: `chat.${item.index === 0 ? 'first' : 'second'}`,
        })),
      })),
    };
  };

  it('maps a legacy tag by scenario and turn number onto the turn id and the catalog model id', () => {
    const legacy = tag({
      device: 'tokay · 8 GB (android)',
      model: 'llama',
      scenario: 'chat',
      turn: 2,
    });
    const failingSecond = [turn({}), { ...failing(), index: 1 }];

    const { status, markdown } = gate(
      [keyed(failingSecond)],
      [keyed(failingSecond)],
      [legacy],
      catalog
    );

    expect(status).toBe(0);
    expect(markdown).toContain('| tokay · 8 GB · android | 0 | 0 | 1 | 0 |');
  });

  it('still matches a tag when the model was renamed and its turn moved', () => {
    const byId = {
      device: 'tokay · 8 GB · android',
      model: 'llama3.2-1b',
      turnId: 'chat.second',
      check: 'answers-question',
      since: '1.4.2',
    };
    const moved = [{ ...failing(), index: 0 }];
    const run = keyed(moved);
    const renamed = {
      ...run,
      models: run.models.map((model) => ({
        ...model,
        name: 'Llama 1B',
        turns: model.turns.map((item) => ({ ...item, turnId: 'chat.second' })),
      })),
    };

    const { status } = gate([renamed], [renamed], [byId], catalog);

    expect(status).toBe(0);
  });
});
