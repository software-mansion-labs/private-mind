import {
  compareRuns,
  comparisonWithHistory,
  previousFinishedRun,
} from '../utils/devBenchmark/history';
import { formatDelta } from '../utils/devBenchmark/delta';
import { modelOf, runOf } from './helpers/benchmarkRuns';

const at = (day: number, overrides = {}) =>
  runOf({
    startedAt: `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`,
    ...overrides,
  });

describe('benchmark history', () => {
  it('compares with the latest earlier finished run on the same device', () => {
    const current = at(20);
    const history = [at(10), at(15), at(25), at(18, { status: 'stopped' })];

    expect(previousFinishedRun(current, history)?.startedAt).toBe(
      at(15).startedAt
    );
  });

  it('prefers a run of a different app version', () => {
    const current = at(20);
    const history = [at(10, { appVersion: '1.4.2' }), at(15)];

    expect(previousFinishedRun(current, history)?.appVersion).toBe('1.4.2');
  });

  it('ignores other devices, simulators and quick runs', () => {
    const current = at(20);
    const history = [
      at(10, { device: { ...current.device, name: 'Pixel 8' } }),
      at(11, { simulator: true }),
      at(12, { mode: 'quick' }),
    ];

    expect(previousFinishedRun(current, history)).toBeNull();
    expect(comparisonWithHistory(current, history)).toBeNull();
  });

  it('chains runs of one device across a reinstall that changed the device id and name', () => {
    const current = at(20);
    const reinstalled = at(15, {
      device: { ...current.device, id: 'new-uuid', name: 'My phone' },
    });
    const withHardware = (run: ReturnType<typeof at>) => ({
      ...run,
      device: { ...run.device, hardwareModel: 'tokay' },
      deviceKey: undefined,
    });

    expect(
      previousFinishedRun(withHardware(current), [withHardware(reinstalled)])
        ?.startedAt
    ).toBe(reinstalled.startedAt);
  });

  it('does not chain runs of another scenario set version', () => {
    const current = at(20);
    const legacy = at(15, { scenarioSetVersion: undefined });

    expect(previousFinishedRun(current, [legacy])).toBeNull();
  });

  it('shows the change of the score and of each category', () => {
    const weaker = runOf({ startedAt: '2026-11-10T10:00:00.000Z' }, [
      modelOf('Model A', ['web-topic-switch']),
      modelOf('Model B', ['web-topic-switch']),
    ]);
    const current = at(20);

    const comparison = compareRuns(current, weaker);

    expect(comparison.scoreDelta).toBeGreaterThan(0);
    expect(comparison.categoryDeltas.web).toBeGreaterThan(0);
    expect(comparison.categoryDeltas.documents).toBe(0);
    expect(comparison.modelDeltas['model-a']).toBeGreaterThan(0);
  });

  it('formats a delta with its sign', () => {
    expect(formatDelta(3)).toBe('+3');
    expect(formatDelta(-2)).toBe('-2');
    expect(formatDelta(0)).toBe('±0');
    expect(formatDelta(null)).toBe('');
  });

  it('never compares with a run that did not finish every model', () => {
    const unfinished = at(10, {
      models: [
        modelOf('Model A'),
        {
          ...modelOf('Model B'),
          scenarios: modelOf('Model B').scenarios.slice(0, 1),
        },
      ],
    });
    const stopped = at(12, { status: 'stopped', finishedAt: undefined });

    expect(previousFinishedRun(at(20), [unfinished, stopped])).toBeNull();
  });

  it('gives no comparison for a run that is still paused', () => {
    const paused = at(20, { status: 'stopped', finishedAt: undefined });

    expect(comparisonWithHistory(paused, [at(10)])).toBeNull();
  });
});
