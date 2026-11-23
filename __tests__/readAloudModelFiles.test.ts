import { models } from 'react-native-executorch';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';
import { fileSizes } from '../__mocks__/expo-file-system';
import {
  allReadAloudSources,
  fileNameOnDisk,
  formatReadAloudSize,
  readAloudDiskBytes,
  removeReadAloudFiles,
  isReadAloudDownloaded,
  localReadAloudModel,
  readAloudDownloadBytes,
  readAloudModelPageUrl,
  readAloudSources,
} from '../utils/readAloudModelFiles';

jest.mock('../utils/storageSpace', () => ({
  ensureStorageFor: jest.fn(),
}));

const mockFetch = ResourceFetcher.fetch as jest.Mock;

describe('readAloudSources', () => {
  it('asks for the backbone, decoder, tokenizer and one voice, never the encoder', () => {
    const sources = readAloudSources('pl_male_standard');
    expect(sources).toHaveLength(4);
    expect(sources.some((source) => /encoder/i.test(source))).toBe(false);
    expect(sources[3]).toContain('pl_male_standard.json');
  });
});

describe('readAloudSources for other voices', () => {
  it('asks for the json of the voice that is needed', () => {
    const sources = readAloudSources('en_male_narrator_2');
    expect(sources).toHaveLength(4);
    expect(sources[3]).toContain('en_male_narrator_2.json');
  });

  it('asks for no voice json when the voice is a custom one', () => {
    const sources = readAloudSources('custom:abc');
    expect(sources).toHaveLength(3);
    expect(sources.some((source) => /voices/.test(source))).toBe(false);
  });
});

describe('readAloudSources with the encoder', () => {
  it('adds the codec encoder last, only when a voice is being created', () => {
    const plain = readAloudSources('custom:x');
    const forCreation = readAloudSources('custom:x', true);
    expect(plain.some((source) => /encoder/i.test(source))).toBe(false);
    expect(forCreation).toHaveLength(plain.length + 1);
    expect(forCreation[forCreation.length - 1]).toMatch(/encoder/i);
  });

  it('counts the encoder in the download size only when asked', () => {
    expect(readAloudDownloadBytes(true)).toBeGreaterThan(
      readAloudDownloadBytes()
    );
  });

  it('is not complete without the encoder when creation needs it', async () => {
    const files = readAloudSources('custom:x').map(
      (source) => `file:///docs/${fileNameOnDisk(source)}`
    );
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      files
    );
    await expect(isReadAloudDownloaded('custom:x')).resolves.toBe(true);
    await expect(isReadAloudDownloaded('custom:x', true)).resolves.toBe(false);
  });

  it('names the local encoder in the model config', async () => {
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      []
    );
    mockFetch.mockResolvedValueOnce([
      'file:///d/backbone.pte',
      'file:///d/decoder.pte',
      'file:///d/tokenizer.json',
      'file:///d/encoder.pte',
    ]);
    const model = await localReadAloudModel('custom:x', jest.fn(), true);
    expect(model.modelPaths.codecEncoder).toBe('/d/encoder.pte');
    expect(model.voices).toBeUndefined();
  });
});

describe('readAloudDownloadBytes', () => {
  it('counts the backbone and the decoder but not the encoder', () => {
    const bytes = readAloudDownloadBytes();
    expect(bytes).toBeGreaterThan(300_000_000);
    expect(bytes).toBeLessThan(500_000_000);
  });
});

describe('isReadAloudDownloaded', () => {
  it('is true when every source is on disk', async () => {
    const files = readAloudSources('en_female_narrator').map(
      (source) => `file:///docs/${fileNameOnDisk(source)}`
    );
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      files
    );
    await expect(isReadAloudDownloaded('en_female_narrator')).resolves.toBe(
      true
    );
  });

  it('is false when a source is missing', async () => {
    const files = readAloudSources('en_female_narrator')
      .slice(1)
      .map((source) => `file:///docs/${fileNameOnDisk(source)}`);
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      files
    );
    await expect(isReadAloudDownloaded('en_female_narrator')).resolves.toBe(
      false
    );
  });
});

describe('localReadAloudModel', () => {
  beforeEach(() => {
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      []
    );
  });

  it('builds a model config of local paths holding only the requested voice', async () => {
    mockFetch.mockResolvedValueOnce([
      'file:///d/backbone.pte',
      'file:///d/decoder.pte',
      'file:///d/tokenizer.json',
      'file:///d/voice.json',
    ]);
    const progress = jest.fn();
    const model = await localReadAloudModel('de_female_standard', progress);
    expect(model).toEqual({
      name: 'reverb',
      modelPaths: {
        backbone: '/d/backbone.pte',
        codecDecoder: '/d/decoder.pte',
      },
      tokenizerPath: '/d/tokenizer.json',
      voices: { de_female_standard: '/d/voice.json' },
    });
    expect(mockFetch).toHaveBeenCalledWith(
      progress,
      ...readAloudSources('de_female_standard')
    );
  });

  it('builds a model config without voices for a custom voice', async () => {
    mockFetch.mockResolvedValueOnce([
      'file:///d/backbone.pte',
      'file:///d/decoder.pte',
      'file:///d/tokenizer.json',
    ]);
    const model = await localReadAloudModel('custom:abc', jest.fn());
    expect(model.voices).toBeUndefined();
    expect(model.modelPaths.backbone).toBe('/d/backbone.pte');
  });

  it('fails when the download did not finish', async () => {
    mockFetch.mockResolvedValueOnce(null);
    await expect(
      localReadAloudModel('de_female_standard', jest.fn())
    ).rejects.toThrow('did not finish');
  });
});

describe('removing the voice model', () => {
  it('names the backbone, decoder, encoder, tokenizer and every preset voice', () => {
    const sources = allReadAloudSources();
    expect(sources.filter((source) => /\/voices\//.test(source))).toHaveLength(
      16
    );
    expect(sources.some((source) => /encoder/i.test(source))).toBe(true);
    expect(sources.some((source) => /decoder/i.test(source))).toBe(true);
    expect(sources.some((source) => /\.pte$/.test(source))).toBe(true);
    expect(sources.some((source) => /tokenizer\.json$/.test(source))).toBe(
      true
    );
  });

  it('deletes exactly those files through the resource fetcher', async () => {
    await removeReadAloudFiles();
    expect(ExpoResourceFetcher.deleteResources).toHaveBeenCalledWith(
      ...allReadAloudSources()
    );
  });
});

describe('readAloudDiskBytes', () => {
  afterEach(() => fileSizes.clear());

  it('adds up the sizes of the read-aloud files and nothing else', async () => {
    const [backbone, decoder] = allReadAloudSources();
    const ours = [backbone!, decoder!].map(
      (source) => `file:///docs/${fileNameOnDisk(source)}`
    );
    const other = 'file:///docs/some_other_model.pte';
    fileSizes.set(ours[0]!, 300_000_000);
    fileSizes.set(ours[1]!, 84_000_000);
    fileSizes.set(other, 900_000_000);
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue([
      ...ours,
      other,
    ]);

    await expect(readAloudDiskBytes()).resolves.toBe(384_000_000);
  });

  it('is zero when nothing is downloaded', async () => {
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      []
    );
    await expect(readAloudDiskBytes()).resolves.toBe(0);
  });
});

describe('formatReadAloudSize', () => {
  it('shows megabytes below a gigabyte and gigabytes above', () => {
    expect(formatReadAloudSize(384_000_000)).toBe('384 MB');
    expect(formatReadAloudSize(1_250_000_000)).toBe('1.25 GB');
  });
});

describe('readAloudModelPageUrl', () => {
  const reverb = models.textToSpeech.REVERB.DEFAULT as {
    tokenizerPath: string;
  };
  const original = reverb.tokenizerPath;

  afterEach(() => {
    reverb.tokenizerPath = original;
  });

  it('points at the repository page of the voice model', () => {
    reverb.tokenizerPath =
      'https://huggingface.co/software-mansion/Reverb-TTS/resolve/v1.0.0/model/tokenizer.json';
    expect(readAloudModelPageUrl()).toBe(
      'https://huggingface.co/software-mansion/Reverb-TTS'
    );
  });

  it('gives nothing when the model is not on Hugging Face', () => {
    reverb.tokenizerPath = 'https://example.com/tokenizer.json';
    expect(readAloudModelPageUrl()).toBeUndefined();
  });
});
