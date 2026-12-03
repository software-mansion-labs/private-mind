import {
  excludesSpeed,
  goldenStatusOf,
  ladderPrompt,
  ladderStepsFor,
  lastOverFirst,
  prefillRate,
  summarize,
  sustainedWindows,
} from '../utils/devBenchmark/extended/speed';
import { estimatePromptTokens } from '../constants/context-window';

describe('speed protocol helpers', () => {
  it('summarises repeats as median, min and max', () => {
    expect(summarize([30, 10, 20])).toMatchObject({
      median: 20,
      min: 10,
      max: 30,
    });
    expect(summarize([])).toBeNull();
  });

  it('turns first token time into a prefill rate', () => {
    expect(prefillRate(512, 1000)).toBe(512);
    expect(prefillRate(512, 0)).toBeNull();
  });

  it('builds prompts at the requested length', () => {
    for (const target of [128, 512, 1024]) {
      const tokens = estimatePromptTokens(ladderPrompt(target));
      expect(tokens).toBeGreaterThanOrEqual(target);
      expect(tokens).toBeLessThan(target * 1.2);
    }
  });

  it('caps the ladder at the context of the model', () => {
    const steps = ladderStepsFor((tokens) => tokens <= 600);
    expect(steps.map((step) => step.skipped === undefined)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('captures a golden prefix once and then compares against it', () => {
    expect(goldenStatusOf(null, 'one, two, three, four')).toBe('captured');
    expect(
      goldenStatusOf('one, two, three, four', 'one, two, three, four')
    ).toBe('matched');
    expect(goldenStatusOf('one, two, three, four', 'one, two, three')).toBe(
      'matched'
    );
    expect(goldenStatusOf('one, two, three, four', 'uno, dos, tres')).toBe(
      'mismatch'
    );
    expect(goldenStatusOf('one, two', '')).toBe('unavailable');
    expect(excludesSpeed('mismatch')).toBe(true);
    expect(excludesSpeed('matched')).toBe(false);
  });

  it('buckets sustained decode into 20 second windows', () => {
    const windows = sustainedWindows(
      [
        { endedAtMs: 5_000, tokens: 100, durationMs: 5_000 },
        { endedAtMs: 15_000, tokens: 100, durationMs: 5_000 },
        { endedAtMs: 45_000, tokens: 60, durationMs: 5_000 },
      ],
      0,
      20
    );
    expect(windows).toEqual([
      { startSeconds: 0, tokPerS: 20 },
      { startSeconds: 40, tokPerS: 12 },
    ]);
    expect(lastOverFirst(windows)).toBeCloseTo(0.6);
    expect(lastOverFirst(windows.slice(0, 1))).toBeNull();
  });
});
