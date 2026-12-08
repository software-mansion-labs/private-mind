import {
  createReverbTextToSpeech as createReverbTextToSpeechUngated,
  createTextEmbedder as createTextEmbedderUngated,
  createWhisperSpeechToText as createWhisperSpeechToTextUngated,
} from 'react-native-executorch';
import { createLLMRunner as createLLMRunnerUngated } from 'react-native-executorch/llm';
import { refuseOnUnsupportedCpu } from './cpuSupport';

type ModuleFactory = (...args: never[]) => Promise<unknown>;

const behindCpuGate = <Factory extends ModuleFactory>(
  factory: () => Factory
): Factory =>
  (async (...args: Parameters<Factory>) => {
    await refuseOnUnsupportedCpu();
    return factory()(...args);
  }) as Factory;

export const createLLMRunner = behindCpuGate(() => createLLMRunnerUngated);
export const createTextEmbedder = behindCpuGate(
  () => createTextEmbedderUngated
);
export const createWhisperSpeechToText = behindCpuGate(
  () => createWhisperSpeechToTextUngated
);
export const createReverbTextToSpeech = behindCpuGate(
  () => createReverbTextToSpeechUngated
);
