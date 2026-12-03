import { benchmarkLaunch } from '../utils/devBenchmark/launchParams';

describe('a dev benchmark opened from a link', () => {
  it('starts a full run on the seed the link names', () => {
    expect(
      benchmarkLaunch({ mode: 'full', seed: '2016', autostart: '1' })
    ).toMatchObject({ mode: 'full', seed: 2016, autostart: true });
  });

  it('opens on the quick mode without starting when the link says nothing', () => {
    expect(benchmarkLaunch({})).toMatchObject({
      mode: 'quick',
      seed: undefined,
      autostart: false,
      webSource: 'fixture',
    });
  });

  it('serves live web results only when the link asks for them', () => {
    expect(benchmarkLaunch({ web: 'live' }).webSource).toBe('live');
    expect(benchmarkLaunch({ web: 'anything' }).webSource).toBe('fixture');
  });

  it('never starts a quick run by itself, since it needs a model picked by hand', () => {
    expect(benchmarkLaunch({ mode: 'quick', autostart: '1' }).autostart).toBe(
      false
    );
  });

  it('ignores a seed that is not a positive whole number', () => {
    for (const seed of ['0', '-3', '1.5', 'abc', '12345678901']) {
      expect(benchmarkLaunch({ mode: 'full', seed }).seed).toBeUndefined();
    }
  });
});
