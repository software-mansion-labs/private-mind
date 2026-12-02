import { Platform } from 'react-native';
import { models, type WhisperSttModel } from 'react-native-executorch';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { FSMN_VAD_BYTES } from '../../sttModelFiles';
import { toLocalPath } from '../../localPath';
import { VOICE_TRANSCRIBER_DOWNLOAD_INCOMPLETE_MESSAGE } from '../../../constants/copy/custom-voice';

const FALLBACK_WHISPER_SMALL_MLX_INT8_BYTES = 289_455_744;
const FALLBACK_WHISPER_SMALL_XNNPACK_INT8_BYTES = 534_980_224;
const FALLBACK_WHISPER_SMALL_TOKENIZER_BYTES = 2_480_466;

export interface TranscriberFile {
  source: string;
  bytes: number;
}

export const voiceTranscriberModel = (): WhisperSttModel => {
  const small = models.speechToText.WHISPER.SMALL;
  return Platform.OS === 'ios' ? small.MLX_INT8 : small.XNNPACK_INT8;
};

export const voiceTranscriberFiles = (): TranscriberFile[] => {
  const { modelPath, tokenizerPath, vadModel } = voiceTranscriberModel();
  return [
    {
      source: modelPath,
      bytes:
        Platform.OS === 'ios'
          ? FALLBACK_WHISPER_SMALL_MLX_INT8_BYTES
          : FALLBACK_WHISPER_SMALL_XNNPACK_INT8_BYTES,
    },
    { source: tokenizerPath, bytes: FALLBACK_WHISPER_SMALL_TOKENIZER_BYTES },
    { source: vadModel.modelPath, bytes: FSMN_VAD_BYTES },
  ];
};

export const voiceTranscriberSources = (): string[] =>
  voiceTranscriberFiles().map(({ source }) => source);

const ignoreProgress = () => {};

export const localVoiceTranscriberModel =
  async (): Promise<WhisperSttModel> => {
    const model = voiceTranscriberModel();
    const sources = voiceTranscriberSources();
    const paths = await ResourceFetcher.fetch(ignoreProgress, ...sources);
    if (!paths || paths.length < sources.length) {
      throw new Error(VOICE_TRANSCRIBER_DOWNLOAD_INCOMPLETE_MESSAGE);
    }
    const [modelPath, tokenizerPath, vadPath] = paths.map(toLocalPath);
    return {
      ...model,
      modelPath,
      tokenizerPath,
      vadModel: { ...model.vadModel, modelPath: vadPath },
    };
  };
