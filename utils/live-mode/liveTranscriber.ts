import {
  createFsmnVoiceActivityDetector,
  models,
  type FsmnVoiceActivityDetector,
} from 'react-native-executorch';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { useSTTStore } from '../../store/sttStore';
import { refuseOnUnsupportedCpu } from '../cpuSupport';
import { toLocalPath } from '../localPath';
import { localWhisperModel } from '../sttModelFiles';
import {
  createCohereTranscribe,
  type CohereLanguage,
} from './cohereTranscribe';

export type LiveSttEngine = 'whisper' | 'cohere';

export interface LiveTranscriber {
  engine: LiveSttEngine;
  voiceDetector: FsmnVoiceActivityDetector;
  transcribe: (utterance: Float32Array) => Promise<string>;
  release: () => void;
}

const COHERE_REPOSITORY =
  'https://huggingface.co/software-mansion/cohere-transcribe-2.0-nano-ExecuTorch/resolve/807d6d8762e7cfad06db84d2cb74bca8a8249450';
const COHERE_MODEL = `${COHERE_REPOSITORY}/xnnpack/cohere_transcribe_2_0_nano_xnnpack_8da4w.pte`;
const COHERE_TOKENIZER = `${COHERE_REPOSITORY}/tokenizer.json`;
const DEFAULT_LANGUAGE: CohereLanguage = 'en';

const ignoreProgress = () => {};

const loadWhisperTranscriber = async (): Promise<LiveTranscriber> => {
  await useSTTStore.getState().ensureLoaded();
  const whisper = await localWhisperModel(ignoreProgress);
  const voiceDetector = await createFsmnVoiceActivityDetector(whisper.vadModel);
  return {
    engine: 'whisper',
    voiceDetector,
    transcribe: async (utterance) => {
      const module = useSTTStore.getState().module;
      if (!module) throw new Error('The dictation model is not loaded.');
      return module.transcribe(utterance, { language: 'en' });
    },
    release: () => {
      voiceDetector.dispose();
      useSTTStore.getState().discardModule();
    },
  };
};

const deviceLanguage = (): string =>
  Intl.DateTimeFormat().resolvedOptions().locale.split('-')[0].toLowerCase();

const loadCohereTranscriber = async (
  wantedLanguage: string | undefined
): Promise<LiveTranscriber> => {
  const voiceModel = models.voiceActivityDetection.FSMN_VAD.XNNPACK_FP32;
  const paths = await ResourceFetcher.fetch(
    ignoreProgress,
    COHERE_MODEL,
    COHERE_TOKENIZER,
    voiceModel.modelPath
  );
  if (!paths || paths.length < 3) {
    throw new Error('The Cohere model download did not finish.');
  }
  const [modelPath, tokenizerPath, voiceModelPath] = paths.map(toLocalPath);
  const voiceDetector = await createFsmnVoiceActivityDetector({
    ...voiceModel,
    modelPath: voiceModelPath,
  });
  try {
    const cohere = await createCohereTranscribe(modelPath, tokenizerPath);
    const wanted = (wantedLanguage ?? deviceLanguage()) as CohereLanguage;
    const language = cohere.languages.includes(wanted)
      ? wanted
      : DEFAULT_LANGUAGE;
    return {
      engine: 'cohere',
      voiceDetector,
      transcribe: (utterance) => cohere.transcribe(utterance, language),
      release: () => {
        voiceDetector.dispose();
        cohere.dispose();
      },
    };
  } catch (error) {
    voiceDetector.dispose();
    throw error;
  }
};

export const loadLiveTranscriber = async (
  engine: LiveSttEngine,
  language?: string
): Promise<LiveTranscriber> => {
  await refuseOnUnsupportedCpu();
  return engine === 'cohere'
    ? loadCohereTranscriber(language)
    : loadWhisperTranscriber();
};
