import {
  createResourceScope,
  loadModel,
  RnExecuTorchError,
  tensor,
  wrapAsync,
  type Tensor,
} from 'react-native-executorch';
import {
  DynamicDim as Dyn,
  f32,
  i64,
  method,
  validateSpec,
} from 'react-native-executorch/schema';
import { argmax } from 'react-native-executorch/math';
import { loadTokenizer } from 'react-native-executorch/nlp';

const NO_SPEECH_TOKEN = '▁';

export const COHERE_LANGUAGES = [
  'en',
  'pl',
  'de',
  'fr',
  'es',
  'it',
  'pt',
  'nl',
  'ja',
  'ko',
  'zh',
  'ar',
  'hi',
  'vi',
] as const;

export type CohereLanguage = (typeof COHERE_LANGUAGES)[number];

export interface CohereTranscribe {
  languages: CohereLanguage[];
  transcribe: (
    audio: Float32Array,
    language: CohereLanguage
  ) => Promise<string>;
  dispose: () => void;
}

const cohereSpec = {
  ...method(
    'encode',
    [f32(Dyn('Samples'))],
    [f32('KvTensors', 'Heads', Dyn('Frames'), 'HeadDim')]
  ),
  ...method(
    'decode',
    [i64(1, 1), i64(1), f32('KvTensors', 'Heads', Dyn('Frames'), 'HeadDim')],
    [f32(1, 'VocabSize')]
  ),
  ...method('get_max_tokens', [], [{ kind: 'Int' }]),
  ...method('get_eos_id', [], [{ kind: 'Int' }]),
} as const;

export async function createCohereTranscribe(
  modelPath: string,
  tokenizerPath: string
): Promise<CohereTranscribe> {
  const scope = createResourceScope();
  const dispose = scope.dispose;

  try {
    const model = scope.track(await wrapAsync(loadModel)(modelPath));
    const tokenizer = scope.track(
      await wrapAsync(loadTokenizer)(tokenizerPath)
    );

    const { dims } = validateSpec(model.schema, { timed: cohereSpec });
    const [kvTensors, heads, headDim, vocabSize] = dims.constant(
      'KvTensors',
      'Heads',
      'HeadDim',
      'VocabSize'
    );
    const [samples] = dims.range('Samples');
    const block = samples.step;
    const maxSamples = samples.max;
    const [maxTokens] = model.execute('get_max_tokens', [], []) as [number];
    const [eosToken] = model.execute('get_eos_id', [], []) as [number];

    const id = (token: string) => {
      try {
        return tokenizer.tokenToId(token);
      } catch {
        throw RnExecuTorchError(
          'LOAD_FAILED',
          `The tokenizer has no "${token}" token`
        );
      }
    };
    const noSpeechToken = id(NO_SPEECH_TOKEN);
    const promptHead = [
      noSpeechToken,
      id('<|startofcontext|>'),
      id('<|startoftranscript|>'),
      id('<|pnc|>'),
      id('<|verbatim|>'),
    ];
    const languageTokens: Partial<Record<CohereLanguage, number>> = {};
    for (const language of COHERE_LANGUAGES) {
      try {
        languageTokens[language] = tokenizer.tokenToId(`<|${language}|>`);
      } catch {
        continue;
      }
    }

    const tensors = [
      tensor('int64', [1]),
      tensor('int64', [1, 1]),
      tensor('float32', [1, vocabSize]),
      tensor('int32', [1, 1]),
    ] as const;
    tensors.forEach(scope.track);
    const [tPosition, tToken, tLogits, tArgmax] = tensors;

    const decodeStep = (
      token: number,
      position: number,
      tKv: Tensor,
      banned?: number
    ): number => {
      'worklet';
      tToken.setData(new BigInt64Array([BigInt(token)]));
      tPosition.setData(new BigInt64Array([BigInt(position)]));
      model.execute('decode', [tToken, tPosition, tKv], [tLogits]);
      if (banned === undefined) {
        return tLogits.through(argmax, tArgmax).getData(new Int32Array(1))[0]!;
      }
      const logits = tLogits.getData(new Float32Array(vocabSize));
      logits[banned] = -Infinity;
      let best = 0;
      for (let i = 1; i < vocabSize; i++)
        if (logits[i]! > logits[best]!) best = i;
      return best;
    };

    const decodePiece = (
      tKv: Tensor,
      prompt: number[],
      banFirst: boolean
    ): number[] => {
      'worklet';
      let next = 0;
      prompt.forEach((token, position) => {
        const last = position === prompt.length - 1;
        next = decodeStep(
          token,
          position,
          tKv,
          last && banFirst ? noSpeechToken : undefined
        );
      });
      const generated: number[] = [];
      let position = prompt.length;
      while (next !== eosToken && position < maxTokens) {
        generated.push(next);
        next = decodeStep(next, position, tKv);
        position++;
      }
      return generated;
    };

    const toBlocks = (audio: Float32Array): Float32Array => {
      'worklet';
      const clipped = audio.subarray(0, maxSamples);
      const length = Math.floor(clipped.length / block) * block;
      if (length >= samples.min) return clipped.slice(0, length);
      const padded = new Float32Array(samples.min);
      padded.set(clipped.subarray(0, samples.min));
      return padded;
    };

    const transcribeWorklet = (
      audio: Float32Array,
      language: CohereLanguage
    ): string => {
      'worklet';
      const languageToken = languageTokens[language] ?? languageTokens.en!;
      const prompt = [...promptHead, languageToken];
      const blocks = toBlocks(audio);
      const frames = blocks.length / block;
      const tAudio = tensor('float32', [blocks.length], blocks);
      const tKv = tensor('float32', [kvTensors, heads, frames, headDim]);
      try {
        model.execute('encode', [tAudio], [tKv]);
        let generated = decodePiece(tKv, prompt, false);
        if (generated.every((token) => token === noSpeechToken)) {
          generated = decodePiece(tKv, prompt, true);
        }
        return tokenizer.decode(Int32Array.from(generated)).trim();
      } finally {
        tAudio.dispose();
        tKv.dispose();
      }
    };

    return {
      languages: COHERE_LANGUAGES.filter(
        (language) => languageTokens[language] !== undefined
      ),
      dispose,
      transcribe: wrapAsync(transcribeWorklet),
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
