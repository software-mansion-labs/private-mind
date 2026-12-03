import {
  releaseBaseline,
  releaseCheck,
  speedLimit,
  type KnownFailureTag,
} from '../utils/devBenchmark/releaseCheck';
import { benchmarkLaunch } from '../utils/devBenchmark/launchParams';
import {
  runsReadAloud,
  runsReferenceModelsOnly,
} from '../utils/devBenchmark/modePlan';
import { isRecordEligible } from '../utils/devBenchmark/records';
import { suiteHashFor } from '../utils/devBenchmark/suite';
import { modelOf, runOf } from './helpers/benchmarkRuns';

const REFERENCE_NAME = 'Qwen 2.5 - 0.5B';
const BASELINE_START = '2026-12-01T10:00:00.000Z';
const RUN_START = '2026-12-02T10:00:00.000Z';

const baselineRun = (failing: string[] = [], tokPerS = 20) =>
  runOf({ startedAt: BASELINE_START, mode: 'full' }, [
    modelOf(REFERENCE_NAME, failing, tokPerS),
  ]);

const releaseRun = (failing: string[] = [], tokPerS = 20) =>
  runOf({ startedAt: RUN_START, mode: 'release' }, [
    modelOf(REFERENCE_NAME, failing, tokPerS),
  ]);

describe('release mode plan', () => {
  it('reads aloud, uses reference models only and never writes records', () => {
    expect(runsReadAloud('release')).toBe(true);
    expect(runsReferenceModelsOnly('release')).toBe(true);
    expect(runsReferenceModelsOnly('full')).toBe(false);
    expect(isRecordEligible(releaseRun())).toBe(false);
  });

  it('keeps the suite hash of the full mode', () => {
    expect(suiteHashFor('release')).toBe(suiteHashFor('full'));
  });

  it('autostarts from a launch link', () => {
    expect(
      benchmarkLaunch({ mode: 'release', autostart: '1', seed: '1016' })
    ).toMatchObject({ mode: 'release', autostart: true, seed: 1016 });
  });
});

describe('release check', () => {
  it('passes when nothing changed', () => {
    const result = releaseCheck(releaseRun(), [baselineRun()], []);
    expect(result.status).toBe('pass');
    expect(result.regressions).toEqual([]);
    expect(result.now.firstTry).toBe(result.now.turns);
  });

  it('fails on a turn that passed before and fails now', () => {
    const result = releaseCheck(releaseRun(['base-chat']), [baselineRun()], []);
    expect(result.status).toBe('fail');
    expect(result.regressions.length).toBeGreaterThan(0);
    expect(result.regressions[0]!.catalogId).toBe('qwen2.5-0.5b');
  });

  it('does not count a flip that is a known failure', () => {
    const first = releaseCheck(releaseRun(['base-chat']), [baselineRun()], []);
    const tags: KnownFailureTag[] = first.regressions.map((flip) => ({
      model: flip.catalogId,
      turnId: flip.turnId,
      check: flip.check!,
    }));
    const result = releaseCheck(
      releaseRun(['base-chat']),
      [baselineRun()],
      tags
    );
    expect(result.status).toBe('pass');
    expect(result.knownFlips).toHaveLength(first.regressions.length);
  });

  it('lists fail to pass flips as improvements', () => {
    const result = releaseCheck(releaseRun(), [baselineRun(['base-chat'])], []);
    expect(result.status).toBe('pass');
    expect(result.improvements.length).toBeGreaterThan(0);
  });

  it('flags a speed drop above the default limit only', () => {
    expect(releaseCheck(releaseRun([], 18), [baselineRun()], []).status).toBe(
      'pass'
    );
    expect(releaseCheck(releaseRun([], 16), [baselineRun()], []).status).toBe(
      'fail'
    );
  });

  it('widens the limit with the spread of the repeats', () => {
    const noisy = modelOf(REFERENCE_NAME);
    noisy.speed = {
      tokPerS: 20,
      ttftMs: 400,
      peakMemoryBytes: 1,
      tokPerSRepeats: [16, 20, 24],
    };
    expect(speedLimit(noisy, modelOf(REFERENCE_NAME))).toBeCloseTo(0.4);
  });

  it('reports no baseline without a comparable earlier run', () => {
    expect(releaseCheck(releaseRun(), [], []).status).toBe('noBaseline');
    const otherDevice = runOf(
      {
        startedAt: BASELINE_START,
        device: { ...baselineRun().device, ramGB: 6 },
      },
      [modelOf(REFERENCE_NAME)]
    );
    expect(releaseBaseline(releaseRun(), [otherDevice])).toBeNull();
  });
});
