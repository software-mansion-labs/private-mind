import {
  categoriesOfTurn,
  categoryOfScenario,
  categoryScores,
  SCENARIO_CATEGORIES,
} from '../utils/devBenchmark/categories';
import { DEV_BENCHMARK_SCENARIOS } from '../utils/devBenchmark/scenarios';
import { STANDARD_SCENARIOS } from '../utils/devBenchmark/standard/suites';
import { modelOf, runOf } from './helpers/benchmarkRuns';

describe('benchmark categories', () => {
  it.each(DEV_BENCHMARK_SCENARIOS.map((scenario) => scenario.id))(
    'maps the scenario %s to a category',
    (id) => {
      expect(categoryOfScenario(id)).not.toBeNull();
    }
  );

  it('maps no scenario that does not exist', () => {
    const ids = [...DEV_BENCHMARK_SCENARIOS, ...STANDARD_SCENARIOS].map(
      (scenario) => scenario.id
    );

    expect(Object.keys(SCENARIO_CATEGORIES).sort()).toEqual([...ids].sort());
  });

  it('counts a non-English turn in the languages category too', () => {
    expect(categoriesOfTurn('base-chat', 0)).toEqual(['chat', 'languages']);
    expect(categoriesOfTurn('base-chat', 1)).toEqual(['chat']);
  });

  it('scores each category as the share of turns that pass, per model and overall', () => {
    const run = runOf({}, [
      modelOf('Model A'),
      modelOf('Model B', ['web-topic-switch']),
    ]);

    const scores = categoryScores(run);
    const web = scores.find((category) => category.id === 'web')!;
    const documents = scores.find((category) => category.id === 'documents')!;

    expect(web.judged).toBe(14);
    expect(web.passed).toBe(11);
    expect(
      web.models.find((m) => m.modelName === 'Model B')!.percent
    ).toBeCloseTo((100 * 4) / 7);
    expect(documents.percent).toBe(100);
  });

  it('shows read aloud only when the Reverb phase produced a score', () => {
    const withReverb = categoryScores(runOf());
    const withoutReverb = categoryScores(runOf({ reverb: undefined }));

    expect(withReverb.some((category) => category.id === 'readAloud')).toBe(
      true
    );
    expect(withoutReverb.some((category) => category.id === 'readAloud')).toBe(
      false
    );
  });

  it('scores a failed Reverb phase as zero', () => {
    const run = runOf({
      reverb: {
        status: 'error',
        error: 'killed',
        chatModel: null,
        quality: 'balanced',
        speed: 1,
        memoryMetric: null,
        texts: [],
      },
    });

    expect(
      categoryScores(run).find((category) => category.id === 'readAloud')!
        .percent
    ).toBe(0);
  });

  it('leaves out categories that have no data, such as tool calling', () => {
    const ids = categoryScores(runOf()).map((category) => category.id);

    expect(ids).not.toContain('toolCalling');
    expect(ids).not.toContain('context');
  });
});
