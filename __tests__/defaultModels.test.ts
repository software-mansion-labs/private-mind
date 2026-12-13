import {
  BIELIK_V3_0_1_5B_QUANTIZED,
  GEMMA4_E2B_MLX_MM,
  GEMMA4_E2B_MLX_MODEL,
  GEMMA4_E2B_VULKAN_MODEL,
  QWEN3_1_7B_QUANTIZED,
} from '../__mocks__/react-native-executorch';
import {
  DEFAULT_MODELS,
  DEFAULT_REPETITION_PENALTY,
  MEMORY_STALL_PASS_COUNT,
  MEMORY_STALL_PASS_MS,
  getGenerationConfigForModel,
  getStartingModels,
  runsOnMlxDelegate,
} from '../constants/default-models';
import { MODEL_EXPORT_SOURCES } from '../constants/model-sources';
import { isModelCompatibleWithRam } from '../utils/modelCompatibility';

describe('getGenerationConfigForModel', () => {
  it('applies the profile repetitionPenalty, which defaults to none', () => {
    expect(
      getGenerationConfigForModel({
        modelName: 'Qwen 3 - 1.7B',
        family: 'Qwen 3',
        modelPath: QWEN3_1_7B_QUANTIZED.modelSource,
      }).repetitionPenalty
    ).toBe(DEFAULT_REPETITION_PENALTY);
    expect(
      getGenerationConfigForModel({
        modelName: 'Custom',
        modelPath: 'https://example.com/custom.pte',
      }).repetitionPenalty
    ).toBe(DEFAULT_REPETITION_PENALTY);
  });
});

describe('the memory stall watch', () => {
  it('watches only the answer being written, never the prompt being read', () => {
    const config = getGenerationConfigForModel({
      modelName: 'Any',
      modelPath: GEMMA4_E2B_MLX_MODEL,
    }) as { stallPrefillPassMs?: number; stallPrefillPassCount?: number };

    expect(config.stallPrefillPassMs).toBeUndefined();
    expect(config.stallPrefillPassCount).toBeUndefined();
  });

  const stallWatchOf = (modelPath: string) => {
    const { stallPassMs, stallPassCount } = getGenerationConfigForModel({
      modelName: 'Any',
      modelPath,
    }) as { stallPassMs?: number; stallPassCount?: number };
    return { stallPassMs, stallPassCount };
  };

  it('is on for the Gemma builds that run on the MLX delegate', () => {
    for (const modelPath of [GEMMA4_E2B_MLX_MODEL, GEMMA4_E2B_MLX_MM]) {
      expect(stallWatchOf(modelPath)).toEqual({
        stallPassMs: MEMORY_STALL_PASS_MS,
        stallPassCount: MEMORY_STALL_PASS_COUNT,
      });
    }
  });

  it('is on for an MLX build a catalog delivers under a newer release', () => {
    expect(
      runsOnMlxDelegate({
        modelPath:
          'https://huggingface.co/software-mansion/react-native-executorch-gemma-4/resolve/v0.11.0/e2b/mlx/gemma4_e2b_mlx_int4.pte',
      })
    ).toBe(true);
  });

  it('stays off for CPU and Vulkan builds', () => {
    for (const modelPath of [
      GEMMA4_E2B_VULKAN_MODEL,
      QWEN3_1_7B_QUANTIZED.modelSource,
      'https://example.com/models/mlx-like-name.pte',
    ]) {
      expect(stallWatchOf(modelPath)).toEqual({
        stallPassMs: undefined,
        stallPassCount: undefined,
      });
    }
  });
});

describe('getStartingModels', () => {
  it('offers only the low-end models that fit below 4 GB RAM', () => {
    expect(getStartingModels(3.99)).toEqual([
      'LFM 2.5 VL - 450M',
      'LFM 2.5 - 1.2B',
    ]);
    expect(getStartingModels(2.75)).toEqual(['LFM 2.5 VL - 450M']);
  });

  it('no longer starts a phone below 4 GB on Qwen 3 0.6B, whose 2.46 GB footprint the system kills', () => {
    expect(getStartingModels(3.99)).not.toContain('Qwen 3 - 0.6B');
    expect(getStartingModels(2.5)).toEqual([]);
  });

  it('offers nothing when no starting model fits the device', () => {
    expect(getStartingModels(0)).toEqual([]);
  });

  it('fills the mid-range list on a 4 GB phone now that Qwen 3 1.7B fits it', () => {
    expect(getStartingModels(4)).toEqual([
      'LFM 3 - 1.7B',
      'Qwen 3 - 1.7B',
      'LFM 2.5 VL - 450M',
    ]);
    expect(getStartingModels(6)).toEqual([
      'LFM 3 - 1.7B',
      'Qwen 3 - 1.7B',
      'Qwen 3 - 0.6B',
    ]);
  });

  it('offers the large models only where the device budget covers them', () => {
    expect(getStartingModels(7.6)).toEqual([
      'LFM 3 - 1.7B',
      'LFM 3 VL - 2B',
      'Gemma 4 - 2B',
    ]);
  });

  it('drops a 6 GB phone down to what it can actually hold', () => {
    expect(getStartingModels(5.4959)).toEqual([
      'LFM 3 - 1.7B',
      'Qwen 3 - 1.7B',
      'Qwen 3 - 0.6B',
    ]);
  });

  it('only recommends compatible models at any RAM size', () => {
    for (let ramGB = 0; ramGB <= 12; ramGB += 0.25) {
      const recommended = getStartingModels(ramGB);
      for (const modelName of recommended) {
        const model = DEFAULT_MODELS.find((m) => m.modelName === modelName)!;
        expect(isModelCompatibleWithRam(model, ramGB)).toBe(true);
      }
    }
  });
});

describe('DEFAULT_MODELS paths', () => {
  it('downloads Bielik from the export the runner can read', () => {
    const bielik = DEFAULT_MODELS.find((m) => m.modelName === 'Bielik - v3.0');
    const bielikExport =
      MODEL_EXPORT_SOURCES[BIELIK_V3_0_1_5B_QUANTIZED.modelName];
    expect(bielik).toMatchObject({
      modelPath: bielikExport!.modelSource,
      tokenizerPath: bielikExport!.tokenizerSource,
      tokenizerConfigPath: bielikExport!.tokenizerConfigSource,
    });
  });

  it('keeps the Qwen 3 generation config on the RNE 1.0 export', () => {
    const qwen = DEFAULT_MODELS.find((m) => m.modelName === 'Qwen 3 - 1.7B')!;
    expect(qwen.modelPath).toContain('/resolve/v1.0.0/');
    expect(getGenerationConfigForModel(qwen)).toMatchObject({
      temperature: 0.6,
      topP: 0.95,
    });
  });

  it('never points a default model at the mutable HF main branch', () => {
    for (const model of DEFAULT_MODELS) {
      for (const path of [
        model.modelPath,
        model.tokenizerPath,
        model.tokenizerConfigPath,
      ]) {
        expect(path).not.toContain('/resolve/main/');
      }
    }
  });
});
