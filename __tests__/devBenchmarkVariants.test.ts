import {
  categoryScores,
  judgedTurnsOf,
} from '../utils/devBenchmark/categories';
import { runProgress } from '../utils/devBenchmark/progress';
import {
  applyRunToRecords,
  emptyRecordBook,
} from '../utils/devBenchmark/records';
import { isModelTested } from '../utils/devBenchmark/report';
import { gateScore } from '../utils/devBenchmark/score';
import { standardTurnsPerModel } from '../utils/devBenchmark/standard/suites';
import {
  CONTEXT_SCENARIO_IDS,
  contextVariantsFor,
  highTemperatureFor,
  TEMPERATURE_SCENARIO_IDS,
  temperatureVariantsFor,
  variantPlanFor,
  variantTurnCount,
} from '../utils/devBenchmark/variants';
import { benchmarkLaunch } from '../utils/devBenchmark/launchParams';
import { modelOf, runOf, wideModelOf } from './helpers/benchmarkRuns';

const ids = (variants: Array<{ id: string }>) =>
  variants.map((variant) => variant.id);

describe('variant planning', () => {
  it('offers low and auto everywhere, high from 6 GB and the 8192 maximum only to a model and device that reach it', () => {
    expect(ids(contextVariantsFor(4, 8192))).toEqual(['ctx:low', 'ctx:auto']);
    expect(ids(contextVariantsFor(6, 8192))).toEqual([
      'ctx:low',
      'ctx:auto',
      'ctx:high',
    ]);
    expect(ids(contextVariantsFor(8, 4096))).toEqual([
      'ctx:low',
      'ctx:auto',
      'ctx:high',
    ]);
    expect(ids(contextVariantsFor(8, 8192))).toEqual([
      'ctx:low',
      'ctx:auto',
      'ctx:high',
      'ctx:max',
    ]);
  });

  it('keeps the high temperature under the cap and drops it when it would equal production', () => {
    expect(highTemperatureFor(0.6)).toBeCloseTo(1.1);
    expect(highTemperatureFor(0.8)).toBe(1.2);
    expect(ids(temperatureVariantsFor(1.2))).toEqual(['temp:low', 'temp:prod']);
  });

  it('runs only the variants that differ from the base set and counts their turns', () => {
    const plan = variantPlanFor(8, 8192, 0.6);

    expect(plan.map((pass) => pass.variant.id)).toEqual([
      'ctx:low',
      'ctx:high',
      'ctx:max',
      'temp:low',
      'temp:high',
    ]);
    expect(plan[0]!.scenarioIds).toEqual(CONTEXT_SCENARIO_IDS);
    expect(plan[3]!.scenarioIds).toEqual(TEMPERATURE_SCENARIO_IDS);
    expect(variantTurnCount(plan)).toBe(3 * 11 + 2 * 17);
  });
});

describe('wide mode results', () => {
  const wide = () =>
    runOf({ mode: 'wide' }, [
      wideModelOf('Model A', [
        {
          id: 'ctx:low',
          scenarios: CONTEXT_SCENARIO_IDS,
          peakMemoryBytes: 2 * 1024 ** 3,
          ttftMs: 300,
        },
        {
          id: 'ctx:max',
          scenarios: CONTEXT_SCENARIO_IDS,
          failing: [{ scenario: 'document-qa', index: 0 }],
          peakMemoryBytes: 3 * 1024 ** 3,
          ttftMs: 900,
        },
        { id: 'temp:low', scenarios: TEMPERATURE_SCENARIO_IDS },
        {
          id: 'temp:high',
          scenarios: TEMPERATURE_SCENARIO_IDS,
          failing: [
            { scenario: 'base-chat', index: 1 },
            { scenario: 'short-facts', index: 0 },
          ],
        },
      ]),
    ]);

  it('keeps the PM Gate Score and the ordinary categories identical to a run without variants', () => {
    const plain = runOf({ mode: 'full' }, [modelOf('Model A')]);

    expect(gateScore(wide())).toEqual(gateScore(plain));
    const ordinary = (run: ReturnType<typeof wide>) =>
      categoryScores(run).filter(
        (category) =>
          category.id !== 'contextWindow' && category.id !== 'robustness'
      );
    expect(ordinary(wide())).toEqual(ordinary(plain));
  });

  it('keeps the score the same when the judged turns carry variants', () => {
    const run = wide();

    expect(gateScore(run, judgedTurnsOf(run))).toEqual(gateScore(run));
  });

  it('scores the context window per variant with the auto variant taken from the base turns', () => {
    const category = categoryScores(wide()).find(
      (item) => item.id === 'contextWindow'
    )!;

    expect(category.variants!.map((variant) => variant.id)).toEqual([
      'ctx:auto',
      'ctx:low',
      'ctx:max',
    ]);
    const byId = Object.fromEntries(
      category.variants!.map((variant) => [variant.id, variant])
    );
    expect(byId['ctx:auto']!.percent).toBe(100);
    expect(byId['ctx:max']!.passed).toBe(10);
    expect(byId['ctx:max']!.judged).toBe(11);
    expect(byId['ctx:max']!.peakMemoryBytes).toBe(3 * 1024 ** 3);
    expect(byId['ctx:max']!.ttftMs).toBe(900);
    expect(byId['ctx:low']!.ttftMs).toBe(300);
    expect(category.judged).toBe(33);
  });

  it('flags a turn that passes at only one temperature as fragile', () => {
    const category = categoryScores(wide()).find(
      (item) => item.id === 'robustness'
    )!;

    expect(category.variants!.map((variant) => variant.id)).toEqual([
      'temp:prod',
      'temp:low',
      'temp:high',
    ]);
    expect(category.fragileTurns).toBe(0);
  });

  it('counts a turn that passes at exactly one of three temperatures as fragile', () => {
    const run = runOf({ mode: 'wide' }, [
      wideModelOf('Model A', [
        {
          id: 'temp:low',
          scenarios: ['base-chat'],
          failing: [{ scenario: 'base-chat', index: 2 }],
        },
        {
          id: 'temp:high',
          scenarios: ['base-chat'],
          failing: [{ scenario: 'base-chat', index: 2 }],
        },
      ]),
    ]);
    run.models[0]!.scenarios.find(
      (item) => item.scenarioId === 'base-chat'
    )!.turns[2]!.verdict = 'pass';

    const category = categoryScores(run).find(
      (item) => item.id === 'robustness'
    )!;

    expect(category.fragileTurns).toBe(1);
  });

  it('shows no variant categories for a run without variants', () => {
    const categories = categoryScores(runOf()).map((item) => item.id);

    expect(categories).not.toContain('contextWindow');
    expect(categories).not.toContain('robustness');
  });

  it('keeps variant percentages in the records, apart from the base measures', () => {
    const { book } = applyRunToRecords(emptyRecordBook(), wide());
    const record = Object.values(book.devices)[0]!;

    expect(record.variants!['ctx:max']).toBe(91);
    expect(record.variants!['ctx:auto']).toBe(100);
    expect(record.score).toBe(gateScore(wide()).total);
  });

  it('does not call a model tested until its variant turns are in', () => {
    const run = wide();
    const model = run.models[0]!;
    expect(isModelTested(model)).toBe(true);

    model.variantTurnsPlanned! += 5;

    expect(isModelTested(model)).toBe(false);
  });

  it('counts variant turns in the progress and the total', () => {
    const run = runOf(
      { mode: 'wide', finishedAt: undefined, status: 'running' },
      [
        wideModelOf('Model A', [
          { id: 'ctx:low', scenarios: ['web-topic-switch'] },
        ]),
      ]
    );
    run.models[0]!.variantTurnsPlanned = 40;

    const progress = runProgress(
      run,
      [{ modelId: run.models[0]!.modelId }],
      Date.now()
    );

    expect(progress.turnsDone).toBe(22 + 3);
    expect(progress.turnsTotal).toBe(22 + 40 + standardTurnsPerModel());
  });
});

describe('the wide launch link', () => {
  it('starts a wide run by itself', () => {
    expect(
      benchmarkLaunch({ mode: 'wide', seed: '7', autostart: '1' })
    ).toMatchObject({ mode: 'wide', seed: 7, autostart: true });
  });
});
