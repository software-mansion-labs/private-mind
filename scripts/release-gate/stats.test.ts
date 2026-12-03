import { spawnSync } from 'child_process';
import * as path from 'path';

const load = () =>
  spawnSync(
    'node',
    [
      '--input-type=module',
      '-e',
      `import * as s from ${JSON.stringify(path.join(__dirname, 'stats.mjs'))};
const first = new Map(Array.from({length: 40}, (_, i) => ['i' + i, i < 30]));
const second = new Map(Array.from({length: 40}, (_, i) => ['i' + i, i < 20]));
console.log(JSON.stringify({
  mcnemar: s.mcnemarExact(10, 0),
  tie: s.mcnemarExact(3, 3),
  none: s.mcnemarExact(0, 0),
  wilson: s.wilson(12, 16),
  outcomes: s.pairedOutcomes(first, second),
  bootstrap: s.pairedBootstrap(first, second, { resamples: 2000 }),
}));`,
    ],
    { encoding: 'utf8' }
  );

describe('release gate statistics', () => {
  const result = JSON.parse(load().stdout);

  it('gives the exact McNemar p value of discordant pairs', () => {
    expect(result.mcnemar).toBeCloseTo(0.001953, 5);
    expect(result.tie).toBe(1);
    expect(result.none).toBe(1);
  });

  it('matches the Wilson interval of the app', () => {
    expect(result.wilson.low).toBeCloseTo(50.5, 0);
    expect(result.wilson.high).toBeCloseTo(89.8, 0);
  });

  it('counts the items that flipped each way', () => {
    expect(result.outcomes).toEqual({ onlyFirst: 10, onlySecond: 0 });
  });

  it('bootstraps a paired difference that excludes zero for a clear drop', () => {
    expect(result.bootstrap.meanDifference).toBeCloseTo(-25, 5);
    expect(result.bootstrap.high).toBeLessThan(0);
  });
});
