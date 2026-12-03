import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const MATRIX = path.join(__dirname, 'matrix.mjs');
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'matrix-test-'));

const judgedRun = ({
  deviceKey = 'Pixel 8 · 8 GB · android',
  startedAt = '2026-12-01T10:00:00.000Z',
  scenarioSetVersion = 2,
  scoreVersion = 2,
  decode = 20,
  quality = 80,
  standardScore = null as number | null,
  build = '1',
} = {}) => ({
  label: 'run',
  deviceKey,
  startedAt,
  appVersion: '1.4.3',
  build,
  mode: 'full',
  scenarioSetVersion,
  scoreVersion,
  models: [
    {
      name: 'Qwen 2.5 - 0.5B',
      catalogId: 'qwen2.5-0.5b',
      measures: {
        decodeTokPerS: decode,
        ttftMs: 400,
        loadMs: 900,
        peakMemoryBytes: 1024 * 1024 * 700,
        quality,
        standardScore,
      },
    },
  ],
});

const run = (runs: unknown[], extra: string[] = []) => {
  const input = path.join(workDir, `in-${Math.random()}.json`);
  const out = path.join(workDir, `out-${Math.random()}`);
  fs.writeFileSync(input, JSON.stringify({ catalog: {}, runs }));
  const result = spawnSync('node', [MATRIX, input, `--out=${out}`, ...extra], {
    encoding: 'utf8',
  });
  return { result, out };
};

describe('matrix.mjs', () => {
  it('keeps the latest run per device and model and its app version', () => {
    const { result, out } = run([
      judgedRun({ decode: 10, build: '1' }),
      judgedRun({
        startedAt: '2026-12-02T10:00:00.000Z',
        decode: 25,
        build: '2',
      }),
    ]);
    expect(result.status).toBe(0);
    const matrix = JSON.parse(
      fs.readFileSync(path.join(out, 'matrix.json'), 'utf8')
    );
    const cell = matrix.devices[0].cells['qwen2.5-0.5b'];
    expect(cell.decodeTokPerS).toBe(25);
    expect(cell.appVersion).toBe('1.4.3 (2)');
    expect(cell.peakMemoryMB).toBeCloseTo(700);
    expect(fs.existsSync(path.join(out, 'matrix.html'))).toBe(true);
  });

  it('adds the standard score of an earlier run to a newer cell without one', () => {
    const { out } = run([
      judgedRun({ standardScore: 55 }),
      judgedRun({ startedAt: '2026-12-02T10:00:00.000Z' }),
    ]);
    const matrix = JSON.parse(
      fs.readFileSync(path.join(out, 'matrix.json'), 'utf8')
    );
    expect(matrix.devices[0].cells['qwen2.5-0.5b'].standardScore).toBe(55);
  });

  it('refuses to mix scenario set versions', () => {
    const { result } = run([judgedRun(), judgedRun({ scenarioSetVersion: 1 })]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/refusing to mix versions/);
  });

  it('filters to one version when asked', () => {
    const { result, out } = run(
      [judgedRun(), judgedRun({ scenarioSetVersion: 1, decode: 99 })],
      ['--scenario-set=2']
    );
    expect(result.status).toBe(0);
    const matrix = JSON.parse(
      fs.readFileSync(path.join(out, 'matrix.json'), 'utf8')
    );
    expect(matrix.devices[0].cells['qwen2.5-0.5b'].decodeTokPerS).toBe(20);
  });

  it('judges a raw app report before tabulating it', () => {
    const raw = {
      startedAt: '2026-12-01T10:00:00.000Z',
      status: 'finished',
      appVersion: '1.4.3',
      build: '3',
      mode: 'full',
      scenarioSetVersion: 2,
      device: {
        id: 'u',
        name: 'iPhone SE',
        platform: 'ios',
        osVersion: '27',
        ramGB: 3.8,
      },
      models: [
        {
          modelId: 1,
          modelName: 'Qwen 2.5 - 0.5B',
          modelSizeGB: 0.4,
          verdict: 'pass',
          loadMs: 800,
          speed: { tokPerS: 31, ttftMs: 500, peakMemoryBytes: 1048576 },
          scenarios: [],
        },
      ],
    };
    const input = path.join(workDir, 'raw.json');
    const out = path.join(workDir, 'raw-out');
    fs.writeFileSync(input, JSON.stringify(raw));
    const result = spawnSync('node', [MATRIX, input, `--out=${out}`], {
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    const matrix = JSON.parse(
      fs.readFileSync(path.join(out, 'matrix.json'), 'utf8')
    );
    expect(matrix.devices[0].cells['qwen2.5-0.5b'].decodeTokPerS).toBe(31);
  });
});
