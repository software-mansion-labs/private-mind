import { modelMeasures } from '../utils/devBenchmark/modelMeasures';
import { modelOf, runOf } from './helpers/benchmarkRuns';

describe('model measures', () => {
  it('exposes the numbers the device by model matrix needs', () => {
    const model = modelOf('Qwen 2.5 - 0.5B', [], 24);
    const measures = modelMeasures(runOf({}, [model]), model);
    expect(measures).toMatchObject({
      catalogId: 'qwen2.5-0.5b',
      decodeTokPerS: 24,
      ttftMs: 400,
      loadMs: 1000,
      peakMemoryBytes: 1024 ** 3,
      quality: 100,
    });
  });

  it('leaves quality empty for a model that did not load', () => {
    const model = { ...modelOf('Model A'), loadError: 'out of memory' };
    expect(modelMeasures(runOf({}, [model]), model).quality).toBeNull();
  });
});
