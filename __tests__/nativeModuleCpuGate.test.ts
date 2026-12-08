import { Platform } from 'react-native';
import { readFile } from '@dr.pogodin/react-native-fs';
import {
  createTextEmbedder,
  createWhisperSpeechToText,
} from 'react-native-executorch';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { createLLMRunner } from 'react-native-executorch/llm';
import { LFMEmbeddings } from '../utils/lfmEmbeddings';
import { LLMEngine } from '../utils/llmEngine';
import { useSTTStore } from '../store/sttStore';
import { isWhisperDownloaded } from '../utils/sttModelFiles';
import { UnsupportedCpuError } from '../utils/cpuSupport';

jest.mock('../utils/sttModelFiles', () => ({
  isWhisperDownloaded: jest.fn(async () => true),
  fetchWhisperFiles: jest.fn(async () => true),
  cancelWhisperFetch: jest.fn(async () => undefined),
  localWhisperModel: jest.fn(async () => ({ modelPath: '/whisper.pte' })),
}));

jest.mock('@dr.pogodin/react-native-fs', () => ({
  ...jest.requireActual('../__mocks__/react-native-fs'),
  readFile: jest.fn(),
}));

jest.mock('../modules/cpu-features', () => ({
  readLseAtomicsFromHwcap: jest.fn(() => 'unknown'),
}));

jest.mock('../store/modelStore', () => ({
  pauseModelDownloadsWhile: jest.fn((work: () => Promise<unknown>) => work()),
}));

const ARMV80_CPUINFO = [
  'processor\t: 0',
  'Features\t: fp asimd evtstrm aes pmull sha1 sha2 crc32 cpuid',
  'CPU part\t: 0xd03',
  '',
].join('\n');

const platform = Platform as { OS: string };
const originalOS = platform.OS;

beforeEach(() => {
  jest.clearAllMocks();
  platform.OS = 'android';
  (readFile as jest.Mock).mockResolvedValue(ARMV80_CPUINFO);
});

afterAll(() => {
  platform.OS = originalOS;
});

describe('native ExecuTorch modules on a CPU without LSE atomics', () => {
  it('never build the embedding model, which the app loads at every start once it is downloaded', async () => {
    const embeddings = new LFMEmbeddings({
      modelSource: 'https://huggingface.co/model.pte',
      tokenizerSource: 'https://huggingface.co/tokenizer.json',
    });

    await expect(embeddings.load()).rejects.toBeInstanceOf(UnsupportedCpuError);
    expect(createTextEmbedder).not.toHaveBeenCalled();
    expect(ResourceFetcher.fetch).not.toHaveBeenCalled();
    expect(embeddings.isLoaded()).toBe(false);
  });

  it('never build the embedding model inside a document or web search operation', async () => {
    const embeddings = new LFMEmbeddings({
      modelSource: '/model.pte',
      tokenizerSource: '/tokenizer.json',
    });
    const operation = jest.fn();

    await expect(embeddings.runWithLoadedModel(operation)).rejects.toThrow(
      UnsupportedCpuError
    );
    expect(operation).not.toHaveBeenCalled();
    expect(createTextEmbedder).not.toHaveBeenCalled();
  });

  it('never build the dictation model', async () => {
    await expect(useSTTStore.getState().ensureLoaded()).rejects.toBeInstanceOf(
      UnsupportedCpuError
    );
    expect(createWhisperSpeechToText).not.toHaveBeenCalled();
    expect(isWhisperDownloaded).not.toHaveBeenCalled();
    expect(useSTTStore.getState().isLoading).toBe(false);
  });

  it('never build a chat model, whatever path asks for one', async () => {
    await expect(
      LLMEngine.load(
        {
          modelSource: '/model.pte',
          tokenizerSource: '/tokenizer.json',
          tokenizerConfigSource: '/tokenizer_config.json',
        },
        jest.fn()
      )
    ).rejects.toBeInstanceOf(UnsupportedCpuError);
    expect(createLLMRunner).not.toHaveBeenCalled();
  });
});
