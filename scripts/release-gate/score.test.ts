import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { gateScore, type JudgedTurn } from '../../utils/devBenchmark/score';
import type { BenchmarkRun } from '../../utils/devBenchmark/types';

const GATE_DIR = __dirname;
const ROOT = path.resolve(GATE_DIR, '../..');
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-score-test-'));

const write = (name: string, value: unknown) => {
  const file = path.join(workDir, name);
  fs.writeFileSync(file, JSON.stringify(value));
  return file;
};

const rawReport = (reverb?: unknown) => ({
  schemaVersion: 2,
  startedAt: '2026-12-01T10:00:00.000Z',
  status: 'finished',
  appVersion: '1.4.3',
  build: '1',
  mode: 'full',
  device: {
    id: 'd',
    name: 'Pixel 8',
    platform: 'android',
    osVersion: '16',
    ramGB: 8,
  },
  seed: 1016,
  models: [
    {
      modelId: 1,
      modelName: 'Model A',
      modelSizeGB: 1,
      verdict: 'pass',
      scenarios: [
        {
          scenarioId: 'document-qa',
          title: 'Document questions',
          verdict: 'pass',
          turns: [
            {
              index: 0,
              prompt: 'What is the codename of the project in this document?',
              verdict: 'pass',
              attempts: [
                {
                  raw: 'The codename is Blue Heron.',
                  tidied: 'The codename is Blue Heron.',
                  final: 'The codename is Blue Heron.',
                  retries: [],
                  generationError: null,
                  timings: { ttftMs: 750, tokPerS: 40, turnMs: 2000 },
                  systemChars: 10,
                  promptMessages: 2,
                  findings: [],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  ...(reverb ? { reverb } : {}),
});

const judgeOutput = (report: unknown) => {
  const output = path.join(workDir, 'judged-out.json');
  const result = spawnSync(
    'npx',
    ['jest', '-c', 'scripts/release-gate/jest.config.js', 'judge.test'],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        RELEASE_GATE_JUDGE_INPUT: write('judge-in.json', [
          { label: 'Pixel 8', report },
        ]),
        RELEASE_GATE_JUDGE_OUTPUT: output,
      },
    }
  );
  expect(result.status).toBe(0);
  return JSON.parse(fs.readFileSync(output, 'utf8')).runs[0];
};

describe('PM Gate Score parity between the app and the Mac side', () => {
  it.each([
    ['without Reverb (an old report)', undefined],
    [
      'with Reverb',
      {
        status: 'ok',
        chatModel: 'Model A',
        quality: 'high',
        speed: 1,
        memoryMetric: null,
        texts: [],
        aggregate: {
          synthesisMs: 1,
          audioSeconds: 1,
          realTimeFactor: 0.25,
          medianRealTimeFactor: 0.25,
          medianTimeToFirstAudioMs: 100,
        },
      },
    ],
  ])('judged score equals the app function %s', (_name, reverb) => {
    const report = rawReport(reverb);
    const run = judgeOutput(report);
    const judged: JudgedTurn[] = run.models.flatMap((model: any) =>
      model.turns.map((turn: any) => ({
        model: model.name,
        scenario: turn.scenario,
        index: turn.index,
        passed: turn.after !== 'fail',
        firstTry: turn.first !== 'fail',
        smoke: turn.smoke,
      }))
    );

    expect(run.score).toEqual(
      gateScore(report as unknown as BenchmarkRun, judged)
    );
    expect(run.score.scoreVersion).toBe(3);
    expect(judged).toHaveLength(1);
    expect(run.score.total).toBeGreaterThan(0);
  });
});

const judgedRun = (
  score: Record<string, unknown> | undefined,
  { simulator = false, afterFail = false } = {}
) => ({
  label: 'Pixel 8',
  simulator,
  appVersion: '1.4.3',
  build: '1',
  device: { name: 'Pixel 8', ramGB: 8, platform: 'android' },
  seed: 1016,
  models: [
    {
      name: 'llama',
      loadError: null,
      loadMs: 1000,
      testTokPerS: 10,
      chatTokPerS: 10,
      peakMemoryBytes: 1,
      turns: [
        {
          scenario: 'chat',
          index: 0,
          language: 'en',
          first: 'pass',
          after: afterFail ? 'fail' : 'pass',
          checks: [],
          afterChecks: [],
          ttftMs: 100,
        },
        {
          scenario: 'chat',
          index: 1,
          language: 'en',
          first: 'pass',
          after: 'pass',
          checks: [],
          afterChecks: [],
          ttftMs: 100,
        },
      ],
    },
  ],
  ...(score ? { score } : {}),
});

const scoreOf = (total: number, version = 1) => ({
  scoreVersion: version,
  total,
  quality: total,
  performance: total,
  stability: total,
});

const report = (current: unknown[], baseline?: unknown[]) => {
  const out = path.join(workDir, 'release-gate.md');
  const result = spawnSync(
    'node',
    [
      path.join(GATE_DIR, 'report.mjs'),
      `--current=${write('current.json', { runs: current })}`,
      ...(baseline
        ? [`--baseline=${write('baseline.json', { runs: baseline })}`]
        : []),
      `--known=${write('known.json', [])}`,
      `--out=${out}`,
    ],
    { encoding: 'utf8' }
  );
  return { status: result.status, markdown: fs.readFileSync(out, 'utf8') };
};

describe('PM Gate Score in the report', () => {
  it('puts the score table at the top with the delta against the baseline', () => {
    const { markdown } = report(
      [judgedRun(scoreOf(80))],
      [judgedRun(scoreOf(70))]
    );

    expect(markdown.indexOf('## PM Gate Score')).toBeLessThan(
      markdown.indexOf('## Quality')
    );
    expect(markdown).toContain(
      '| Pixel 8 · 8 GB · android | 80 | 80 | 80 | 80 | +10 (was 70) | 100.0% (+0.0) |'
    );
  });

  it('reports quality on the turns both builds ran', () => {
    const { markdown } = report(
      [judgedRun(scoreOf(80))],
      [judgedRun(scoreOf(70), { afterFail: true })]
    );

    expect(markdown).toContain('100.0% (+50.0)');
  });

  it('does not change the verdict', () => {
    const { status } = report(
      [judgedRun(scoreOf(10))],
      [judgedRun(scoreOf(90))]
    );

    expect(status).toBe(0);
  });

  it('labels a simulator score', () => {
    const { markdown } = report([judgedRun(scoreOf(80), { simulator: true })]);

    expect(markdown).toContain('80 · simulator (speed not comparable)');
  });

  it('does not compare across score versions', () => {
    const { markdown } = report(
      [judgedRun(scoreOf(80))],
      [judgedRun(scoreOf(70, 2))]
    );

    expect(markdown).toContain('different score version');
  });

  it('gives an old baseline without a score no delta', () => {
    const { markdown } = report(
      [judgedRun(scoreOf(80))],
      [judgedRun(undefined)]
    );

    expect(markdown).toContain('no baseline score');
  });

  it('reads reports that carry no score', () => {
    const { status, markdown } = report([judgedRun(undefined)]);

    expect(status).toBe(0);
    expect(markdown).toContain('No score in these reports.');
  });
});
