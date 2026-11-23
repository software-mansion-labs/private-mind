const makeModelConstants = (name: string) => ({
  modelName: name,
  modelSource: `https://huggingface.co/mock/${name}/model.pte`,
  tokenizerSource: `https://huggingface.co/mock/${name}/tokenizer.json`,
  tokenizerConfigSource: `https://huggingface.co/mock/${name}/tokenizer_config.json`,
});

export const QWEN3_0_6B_QUANTIZED = makeModelConstants('qwen3-0.6b-quantized');
export const QWEN3_0_6B = makeModelConstants('qwen3-0.6b');
export const QWEN3_1_7B = makeModelConstants('qwen3-1.7b');
export const QWEN3_1_7B_QUANTIZED = {
  ...makeModelConstants('qwen3-1.7b-quantized'),
  generationConfig: { temperature: 0.6, topP: 0.95 },
};
export const QWEN3_4B = makeModelConstants('qwen3-4b');
export const QWEN3_4B_QUANTIZED = makeModelConstants('qwen3-4b-quantized');
export const LLAMA3_2_1B = makeModelConstants('llama3.2-1b');
export const LLAMA3_2_1B_QLORA = makeModelConstants('llama3.2-1b-qlora');
export const LLAMA3_2_1B_SPINQUANT = makeModelConstants(
  'llama-3.2-1b-spinquant'
);
export const LLAMA3_2_3B = makeModelConstants('llama3.2-3b');
export const LLAMA3_2_3B_QLORA = makeModelConstants('llama3.2-3b-qlora');
export const LLAMA3_2_3B_SPINQUANT = makeModelConstants(
  'llama-3.2-3b-spinquant'
);
export const HAMMER2_1_0_5B = makeModelConstants('hammer2.1-0.5b');
export const HAMMER2_1_0_5B_QUANTIZED = makeModelConstants(
  'hammer2.1-0.5b-quantized'
);
export const HAMMER2_1_1_5B = makeModelConstants('hammer2.1-1.5b');
export const HAMMER2_1_1_5B_QUANTIZED = makeModelConstants(
  'hammer2.1-1.5b-quantized'
);
export const HAMMER2_1_3B = makeModelConstants('hammer2.1-3b');
export const HAMMER2_1_3B_QUANTIZED = makeModelConstants(
  'hammer2.1-3b-quantized'
);
export const QWEN2_5_0_5B = makeModelConstants('qwen2.5-0.5b');
export const QWEN2_5_0_5B_QUANTIZED = makeModelConstants(
  'qwen2.5-0.5b-quantized'
);
export const QWEN2_5_1_5B = makeModelConstants('qwen2.5-1.5b');
export const QWEN2_5_1_5B_QUANTIZED = makeModelConstants(
  'qwen2.5-1.5b-quantized'
);
export const QWEN2_5_3B = makeModelConstants('qwen2.5-3b');
export const QWEN2_5_3B_QUANTIZED = makeModelConstants('qwen2.5-3b-quantized');
export const PHI_4_MINI_4B = makeModelConstants('phi4-mini-4b');
export const PHI_4_MINI_4B_QUANTIZED = makeModelConstants(
  'phi4-mini-4b-quantized'
);
export const LFM2_5_1_2B_INSTRUCT = makeModelConstants('lfm2.5-1.2b-instruct');
export const LFM2_5_1_2B_INSTRUCT_QUANTIZED = makeModelConstants(
  'lfm2.5-1.2b-instruct-quantized'
);
export const LFM2_VL_1_6B_QUANTIZED = makeModelConstants(
  'lfm2-vl-1.6b-quantized'
);
export const LFM2_VL_450M_QUANTIZED = makeModelConstants(
  'lfm2-vl-450m-quantized'
);
export const LFM2_5_VL_1_6B_QUANTIZED = makeModelConstants(
  'lfm2.5-vl-1.6b-quantized'
);
export const LFM2_5_VL_450M_QUANTIZED = makeModelConstants(
  'lfm2.5-vl-450m-quantized'
);
export const BIELIK_V3_0_1_5B_QUANTIZED = makeModelConstants(
  'bielik-v3.0-1.5b-quantized'
);
const gemma4E2b = makeModelConstants('gemma4-e2b');
const gemma4E2bBase = 'https://huggingface.co/mock/gemma4-e2b';
const gemma4E2bMultimodalBase = 'https://huggingface.co/mock/gemma4-e2b-mm';

export const GEMMA4_E2B_MLX_MODEL = `${gemma4E2bBase}/mlx/model.pte`;
export const GEMMA4_E2B_VULKAN_MODEL = `${gemma4E2bBase}/vulkan/model.pte`;
export const GEMMA4_E2B_XNNPACK_MODEL = `${gemma4E2bBase}/xnnpack/model.pte`;
export const GEMMA4_E2B_MLX_MM = `${gemma4E2bMultimodalBase}/mlx/model.pte`;
export const GEMMA4_E2B_VULKAN_MM = `${gemma4E2bMultimodalBase}/vulkan/model.pte`;
export const GEMMA4_E2B_XNNPACK_MM = `${gemma4E2bMultimodalBase}/xnnpack/model.pte`;
export const GEMMA4_E2B_TOKENIZER = gemma4E2b.tokenizerSource;
export const GEMMA4_E2B_TOKENIZER_CONFIG = gemma4E2b.tokenizerConfigSource;
export const WHISPER_TINY_EN = 'whisper-tiny-en';

export const LLMModule = {
  fromCustomModel: jest.fn(),
  fromModelName: jest.fn(),
};

export const SpeechToTextModule = {
  fromModelName: jest.fn(),
};

export const createWhisperSpeechToText = jest.fn();
export const createReverbTextToSpeech = jest.fn();

export const REVERB_FRAME_RATE = 25;

const spokenWeight = (text: string): number => {
  let weight = 0;
  for (const char of text) {
    if (/\p{Z}/u.test(char)) weight += 0.2;
    else if (/\p{M}/u.test(char)) weight += 0;
    else if (/[\p{P}\p{S}]/u.test(char)) weight += 0.5;
    else if (/\p{N}/u.test(char)) weight += 3.5;
    else weight += 1;
  }
  return weight;
};

const estimateTargetFrames = (
  text: string,
  referenceText: string,
  referenceFrames: number
): number => {
  let frames =
    (spokenWeight(text) / Math.max(spokenWeight(referenceText), 1)) *
    referenceFrames;
  if (frames < 50) frames = 50 * Math.pow(frames / 50, 1 / 3);
  return Math.max(1, Math.floor(frames));
};

const CLOSERS = /["'”’»)\]}]+$/u;
const EOS_PATTERN = /[.?!;…|।॥¿¡。．！？；]/;
const PAUSE_PATTERN = /[,:\u2014\u00AB\u00BB、，：〜～]/;

const splitAfter = (words: readonly string[], boundary: RegExp): string[][] => {
  const runs: string[][] = [[]];
  for (const word of words) {
    runs[runs.length - 1]!.push(word);
    if (boundary.test(word.replace(CLOSERS, '').slice(-1))) runs.push([]);
  }
  return runs.filter((run) => run.length > 0);
};

const partitionReverbText = (
  text: string,
  duration: (chunk: string) => number,
  options?: { maxDuration?: number; fits?: (chunk: string) => boolean }
): string[] => {
  const maxDuration = options?.maxDuration ?? 20;
  const fits = (words: readonly string[]): boolean => {
    const chunk = words.join(' ');
    return duration(chunk) <= maxDuration && (options?.fits?.(chunk) ?? true);
  };
  const boundaries = [EOS_PATTERN, PAUSE_PATTERN];
  const queue = splitAfter(text.split(/\s+/).filter(Boolean), EOS_PATTERN).map(
    (words) => ({ words, level: 0 })
  );
  const chunks: string[] = [];
  let current: string[] = [];
  while (queue.length > 0) {
    const unit = queue.shift()!;
    if (fits([...current, ...unit.words])) {
      current = [...current, ...unit.words];
    } else if (current.length > 0) {
      chunks.push(current.join(' '));
      current = [];
      queue.unshift(unit);
    } else if (unit.words.length === 1) {
      chunks.push(unit.words[0]!);
    } else {
      let level = unit.level + 1;
      let pieces =
        level < boundaries.length
          ? splitAfter(unit.words, boundaries[level]!)
          : [];
      if (pieces.length < 2) {
        level = boundaries.length;
        pieces = unit.words.map((word) => [word]);
      }
      queue.unshift(...pieces.map((words) => ({ words, level })));
    }
  }
  if (current.length > 0) chunks.push(current.join(' '));
  return chunks;
};

export const speech = { estimateTargetFrames, partitionReverbText };

const whisperVariant = (backend: string) => ({
  modelPath: `https://huggingface.co/mock/whisper-tiny.en/${backend}/whisper.pte`,
  tokenizerPath: 'https://huggingface.co/mock/whisper-tiny.en/tokenizer.json',
  supportedLanguages: ['en'],
  vadModel: {
    modelPath: 'https://huggingface.co/mock/fsmn-vad/vad.pte',
    defaultOptions: { speechThreshold: 0.6 },
  },
});

const REVERB_ROOT = 'https://huggingface.co/mock/Reverb-TTS';
const REVERB_VOICES = [
  'de_female_standard',
  'de_male_standard',
  'en_female_narrator',
  'en_female_whisper',
  'en_male_angry',
  'en_male_narrator_1',
  'en_male_narrator_2',
  'es_male_standard_1',
  'es_male_standard_2',
  'fr_female_standard',
  'fr_male_standard',
  'it_male_expressive',
  'it_male_standard',
  'pl_male_standard',
  'pt_female_standard',
  'pt_male_standard',
].reduce(
  (voices, name) => ({
    ...voices,
    [name]: `${REVERB_ROOT}/voices/${name}.json`,
  }),
  {} as Record<string, string>
);

export const models = {
  textToSpeech: {
    REVERB: {
      DEFAULT: {
        name: 'reverb',
        modelPaths: {
          backbone: `${REVERB_ROOT}/model/reverb_mlx_int8.pte`,
          codecDecoder: `${REVERB_ROOT}/decoder/codec_decoder.pte`,
          codecEncoder: `${REVERB_ROOT}/encoder/codec_encoder.pte`,
        },
        tokenizerPath: `${REVERB_ROOT}/model/tokenizer.json`,
        voices: REVERB_VOICES,
      },
    },
  },
  speechToText: {
    WHISPER: {
      EN: {
        TINY: {
          COREML_FP16: whisperVariant('coreml'),
          XNNPACK_FP32: whisperVariant('xnnpack'),
        },
      },
    },
  },
};

export const TextEmbeddingsModule = {
  fromCustomModel: jest.fn(),
};

export const createTextEmbedder = jest.fn(async () => ({
  embed: jest.fn(async () => new Float32Array([0.1, 0.2, 0.3])),
  embedWorklet: jest.fn(),
  dispose: jest.fn(),
}));

export const ResourceFetcher = {
  fetch: jest.fn(),
};

export enum RnExecutorchErrorCode {
  DownloadInterrupted = 118,
  ResourceFetcherDownloadInProgress = 181,
  ResourceFetcherNotActive = 184,
}

export class RnExecutorchError extends Error {
  public code: RnExecutorchErrorCode | number;

  constructor(code: RnExecutorchErrorCode | number, message?: string) {
    super(message ?? `RnExecutorchError ${code}`);
    this.name = 'RnExecutorchError';
    this.code = code;
  }
}

const actualResourceFetcherUtils = () =>
  jest.requireActual(
    '../node_modules/react-native-executorch/lib/module/legacy/src/utils/ResourceFetcherUtils'
  ).ResourceFetcherUtils;

export const ResourceFetcherUtils = {
  getFilenameFromUri: (uri: string): string =>
    actualResourceFetcherUtils().getFilenameFromUri(uri),
};

export const wrapAsync =
  <Args extends unknown[], R>(fn: (...args: Args) => R) =>
  async (...args: Args): Promise<R> =>
    fn(...args);
