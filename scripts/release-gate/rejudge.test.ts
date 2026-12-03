import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  deviceKeyOf,
  migrateDeviceKey,
} from '../../utils/devBenchmark/deviceKey';

const GATE_DIR = __dirname;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-rejudge-test-'));

const CODENAME_PROMPT = 'What is the codename of the project in this document?';

const attempt = (final: string, findings: unknown[]) => ({
  raw: final,
  tidied: final,
  final,
  retries: [],
  generationError: null,
  timings: { ttftMs: 700, tokPerS: 30, turnMs: 2000 },
  systemChars: 10,
  promptMessages: 2,
  findings,
});

const report = {
  schemaVersion: 2,
  startedAt: '2026-12-01T10:00:00.000Z',
  status: 'finished',
  appVersion: '1.4.2',
  build: '45',
  mode: 'full',
  device: {
    id: 'uuid',
    name: 'iPhone SE',
    platform: 'ios',
    osVersion: '27',
    ramGB: 3.8,
  },
  seed: 1016,
  models: [
    {
      modelId: 7,
      modelName: 'Qwen 2.5 - 0.5B',
      modelSizeGB: 0.4,
      verdict: 'fail',
      scenarios: [
        {
          scenarioId: 'document-qa',
          title: 'Document questions',
          verdict: 'fail',
          turns: [
            {
              index: 0,
              prompt: CODENAME_PROMPT,
              verdict: 'fail',
              attempts: [
                attempt('Blue Heron', [
                  {
                    check: 'cut-off',
                    severity: 'fail',
                    expected: 'a finished answer',
                    actual: 'ends mid-sentence',
                  },
                ]),
              ],
            },
          ],
        },
      ],
    },
  ],
};

describe('run.mjs --rejudge', () => {
  const file = path.join(workDir, 'report.json');

  beforeAll(() => {
    fs.writeFileSync(file, JSON.stringify(report));
  });

  it('re-judges a stored report and shows the old and the new pass rate', () => {
    const out = path.join(workDir, 'judged.json');
    const result = spawnSync(
      'node',
      [path.join(GATE_DIR, 'run.mjs'), '--rejudge', file, `--out=${out}`],
      { encoding: 'utf8' }
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('False positives removed');
    expect(result.stdout).toContain('iPhone SE · 4 GB · ios');
    expect(result.stdout).toContain('Qwen 2.5 - 0.5B · docqa.memo.codename');
    const judged = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(judged.runs[0].rejudge).toMatchObject({
      storedFailed: 1,
      nowFailed: 0,
      falsePositivesRemoved: 1,
    });
    expect(judged.runs[0].models[0].catalogId).toBe('qwen2.5-0.5b');
    expect(judged.catalog.scenarioSetVersion).toBe(2);
  });
});

describe('the device key of the Mac side', () => {
  it('equals the app function for new and legacy keys', () => {
    const script = `
      import { formatDeviceKey, migrateDeviceKey } from '${path.join(GATE_DIR, 'known.mjs')}';
      console.log(JSON.stringify([
        formatDeviceKey('iPhone18,3', 7.5, 'ios', false),
        formatDeviceKey('SM-G781B', 5.5, 'android', true),
        migrateDeviceKey('iPhone SE · 3.8 GB (ios, simulator)'),
      ]));
    `;
    const result = spawnSync('node', ['--input-type=module', '-e', script], {
      encoding: 'utf8',
    });

    expect(JSON.parse(result.stdout)).toEqual([
      deviceKeyOf(
        { name: 'x', hardwareModel: 'iPhone18,3', ramGB: 7.5, platform: 'ios' },
        false
      ),
      deviceKeyOf(
        {
          name: 'x',
          hardwareModel: 'SM-G781B',
          ramGB: 5.5,
          platform: 'android',
        },
        true
      ),
      migrateDeviceKey('iPhone SE · 3.8 GB (ios, simulator)'),
    ]);
  });
});
