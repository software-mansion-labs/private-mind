import { modelEntries } from '../utils/devBenchmark/leaderboard';
import { modelOf, runOf } from './helpers/benchmarkRuns';

describe('benchmark leaderboard', () => {
  it('orders tested models by score, then models that did not load, then skipped ones', () => {
    const run = runOf({}, [
      { ...modelOf('Skipped'), skippedReason: 'needs 9 GB', scenarios: [] },
      { ...modelOf('Broken'), loadError: 'out of memory', scenarios: [] },
      modelOf('Weak', ['base-chat', 'web-topic-switch']),
      modelOf('Strong'),
      modelOf('Middle', ['web-topic-switch']),
    ]);

    const entries = modelEntries(run);

    expect(entries.map((entry) => entry.model.modelName)).toEqual([
      'Strong',
      'Middle',
      'Weak',
      'Broken',
      'Skipped',
    ]);
    expect(entries.map((entry) => entry.state)).toEqual([
      'tested',
      'tested',
      'tested',
      'loadFailed',
      'skipped',
    ]);
    expect(entries[0]!.score!).toBeGreaterThan(entries[1]!.score!);
    expect(entries[3]!.score).toBeNull();
  });

  it('carries speed next to the score', () => {
    const [entry] = modelEntries(runOf({}, [modelOf('Fast', [], 31)]));

    expect(entry!.tokPerS).toBe(31);
    expect(entry!.ttftMs).toBe(400);
  });
});
