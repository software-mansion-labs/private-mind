import { createTextEmbedder } from 'react-native-executorch';
import { existingFiles } from '../__mocks__/expo-file-system';
import {
  downloadedCopyUri,
  preferDownloadedCopy,
} from '../utils/downloadedCopy';
import { LFMEmbeddings } from '../utils/lfmEmbeddings';
import { ModelFileFetcher } from '../utils/modelFileFetcher';

const MODEL_URL =
  'https://huggingface.co/software-mansion/react-native-executorch-llama-3.2/resolve/v0.4.0/llama-3.2-1B/QLoRA/llama3_2_qat_lora.pte';
const MODEL_FILE_URI =
  'file:///documents/react-native-executorch/huggingface.co_software-mansion_react-native-executorch-llama-3.2_resolve_v0.4.0_llama-3.2-1B_QLoRA_llama3_2_qat_lora.pte';

const mockCreateTextEmbedder = createTextEmbedder as jest.Mock;
const mockFetch = ModelFileFetcher.fetch as jest.Mock;

beforeEach(() => {
  existingFiles.clear();
  mockCreateTextEmbedder.mockClear();
  mockFetch.mockReset();
});

describe('downloadedCopyUri', () => {
  const CACHED_FILE_URI =
    'file:///rne-cache/react-native-executorch/llama3_2_qat_lora.pte';

  it('points at the cache the engine downloads into', () => {
    expect(downloadedCopyUri(MODEL_URL)).toBe(CACHED_FILE_URI);
  });

  it('keeps using a file downloaded before RNE 1.0', () => {
    existingFiles.add(MODEL_FILE_URI);
    expect(downloadedCopyUri(MODEL_URL)).toBe(MODEL_FILE_URI);
  });

  it('prefers the engine cache when both copies exist', () => {
    existingFiles.add(MODEL_FILE_URI);
    existingFiles.add(CACHED_FILE_URI);
    expect(downloadedCopyUri(MODEL_URL)).toBe(CACHED_FILE_URI);
  });

  it('finds the pre-1.0 file despite a backend fragment', () => {
    existingFiles.add(MODEL_FILE_URI);
    expect(downloadedCopyUri(`${MODEL_URL}#mlx`)).toBe(MODEL_FILE_URI);
  });
});

describe('preferDownloadedCopy', () => {
  it('swaps a remote url for its file once the file is on disk', () => {
    existingFiles.add(MODEL_FILE_URI);
    expect(preferDownloadedCopy(MODEL_URL)).toBe(MODEL_FILE_URI);
  });

  it('keeps the url when the file is missing', () => {
    expect(preferDownloadedCopy(MODEL_URL)).toBe(MODEL_URL);
  });

  it('leaves local files and bundled assets untouched', () => {
    expect(preferDownloadedCopy('file:///models/custom.pte')).toBe(
      'file:///models/custom.pte'
    );
    expect(preferDownloadedCopy(42)).toBe(42);
  });
});

describe('LFMEmbeddings.load', () => {
  const TOKENIZER_URL = 'https://example.com/embedding/tokenizer.json';
  const TOKENIZER_FILE_URI =
    'file:///documents/react-native-executorch/example.com_embedding_tokenizer.json';

  it('loads a downloaded embedding model from disk without the network', async () => {
    existingFiles.add(MODEL_FILE_URI);
    existingFiles.add(TOKENIZER_FILE_URI);

    await new LFMEmbeddings({
      modelSource: MODEL_URL,
      tokenizerSource: TOKENIZER_URL,
    }).load();

    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockCreateTextEmbedder).toHaveBeenCalledWith({
      modelPath: MODEL_FILE_URI.replace('file://', ''),
      tokenizerPath: TOKENIZER_FILE_URI.replace('file://', ''),
    });
  });

  it('downloads the embedding model first when it is not on disk', async () => {
    mockFetch.mockResolvedValue([
      'file:///downloaded/model.pte',
      'file:///downloaded/tokenizer.json',
    ]);

    await new LFMEmbeddings({
      modelSource: MODEL_URL,
      tokenizerSource: TOKENIZER_URL,
    }).load();

    expect(mockFetch).toHaveBeenCalledWith(
      expect.any(Function),
      MODEL_URL,
      TOKENIZER_URL
    );
    expect(mockCreateTextEmbedder).toHaveBeenCalledWith({
      modelPath: '/downloaded/model.pte',
      tokenizerPath: '/downloaded/tokenizer.json',
    });
  });

  it('refuses to load when the download is cancelled', async () => {
    mockFetch.mockResolvedValue(null);

    await expect(
      new LFMEmbeddings({
        modelSource: MODEL_URL,
        tokenizerSource: TOKENIZER_URL,
      }).load()
    ).rejects.toThrow('did not finish');
    expect(mockCreateTextEmbedder).not.toHaveBeenCalled();
  });
});
