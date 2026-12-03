import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const GATE_DIR = __dirname;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reverb-gate-test-'));

interface ReverbFixture {
  status?: 'ok' | 'error' | 'skipped';
  rtf?: number;
  error?: string;
}

const reverbOf = ({ status = 'ok', rtf = 0.5, error }: ReverbFixture) => ({
  status,
  error: error ?? null,
  skipped: status === 'skipped' ? 'offline' : null,
  chatModel: 'Qwen 3 4B',
  modelLoadMs: 2000,
  peakMemoryBytes: 2 * 1024 ** 3,
  realTimeFactor: rtf,
  medianRealTimeFactor: rtf,
  medianTimeToFirstAudioMs: 800,
});

const runOf = (
  reverb: ReturnType<typeof reverbOf> | null | undefined,
  { device = 'Pixel 8', simulator = false } = {}
) => ({
  label: device,
  simulator,
  appVersion: '1.4.3',
  build: '1',
  device: { name: device, ramGB: 8, platform: 'android' },
  seed: 1016,
  models: [],
  ...(reverb === undefined ? {} : { reverb }),
});

const write = (name: string, value: unknown) => {
  const file = path.join(workDir, name);
  fs.writeFileSync(file, JSON.stringify(value));
  return file;
};

const gate = (current: unknown[], baseline?: unknown[]) => {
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

describe('release gate Reverb section', () => {
  it('shows a table per device with the change against the baseline', () => {
    const { status, markdown } = gate(
      [runOf(reverbOf({ rtf: 0.55 }))],
      [runOf(reverbOf({ rtf: 0.5 }))]
    );

    expect(status).toBe(0);
    expect(markdown).toContain('## Read aloud (Reverb)');
    expect(markdown).toContain(
      '| Pixel 8 · 8 GB (android) | Qwen 3 4B | 2.0 s (+0.0 s) | 0.8 s (+0.0 s) | 0.55 (+10%) | 2.00 GB | ok |'
    );
  });

  it('fails when the median real-time factor is more than 15% worse', () => {
    const { status, markdown } = gate(
      [runOf(reverbOf({ rtf: 0.6 }))],
      [runOf(reverbOf({ rtf: 0.5 }))]
    );

    expect(status).toBe(1);
    expect(markdown).toContain('real-time factor got 20% worse');
  });

  it('does not fail on a faster or slightly slower factor', () => {
    expect(
      gate([runOf(reverbOf({ rtf: 0.4 }))], [runOf(reverbOf({ rtf: 0.5 }))])
        .status
    ).toBe(0);
    expect(
      gate([runOf(reverbOf({ rtf: 0.57 }))], [runOf(reverbOf({ rtf: 0.5 }))])
        .status
    ).toBe(0);
  });

  it('does not count a simulator factor towards the verdict', () => {
    const { status } = gate(
      [runOf(reverbOf({ rtf: 1 }), { simulator: true })],
      [runOf(reverbOf({ rtf: 0.5 }), { simulator: true })]
    );

    expect(status).toBe(0);
  });

  it('fails when Reverb loaded on the baseline and now errors', () => {
    const { status, markdown } = gate(
      [runOf(reverbOf({ status: 'error', error: 'killed for memory' }))],
      [runOf(reverbOf({}))]
    );

    expect(status).toBe(1);
    expect(markdown).toContain('Reverb loaded on the baseline but now fails');
    expect(markdown).toContain('failed: killed for memory');
  });

  it('stays informational without a Reverb result in the baseline', () => {
    const failing = runOf(reverbOf({ status: 'error', error: 'boom' }));

    expect(gate([runOf(reverbOf({ rtf: 5 }))], [runOf(undefined)]).status).toBe(
      0
    );
    expect(gate([failing], [runOf(null)]).status).toBe(0);
    expect(
      gate([failing], [runOf(reverbOf({ status: 'skipped' }))]).status
    ).toBe(0);
    expect(gate([runOf(reverbOf({ rtf: 5 }))]).status).toBe(0);
  });

  it('reads reports that carry no Reverb section at all', () => {
    const { status, markdown } = gate([runOf(undefined)], [runOf(undefined)]);

    expect(status).toBe(0);
    expect(markdown).toContain('No Reverb phase in these reports.');
  });
});
