import { Platform } from 'react-native';
import { models, speech } from 'react-native-executorch';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';
import { fileSizes } from '../__mocks__/expo-file-system';
import { ensureStorageFor } from '../utils/storageSpace';
import {
  allReadAloudSources,
  fileNameOnDisk,
  formatReadAloudSize,
  readAloudDiskBytes,
  removeReadAloudFiles,
  isReadAloudDownloaded,
  isReadAloudModelDownloaded,
  localReadAloudModel,
  readAloudDownloadBytes,
  readAloudModelPageUrl,
  readAloudSources,
  remoteReadAloudBytes,
} from '../utils/read-aloud/readAloudModelFiles';

jest.mock('../utils/storageSpace', () => ({
  ensureStorageFor: jest.fn(),
}));

const mockFetch = ResourceFetcher.fetch as jest.Mock;
const mockEnsureStorage = ensureStorageFor as jest.Mock;

const pathsPaddedForEveryRequest =
  (paths: string[]) =>
  async (_progress: unknown, ...sources: string[]) => [
    ...paths,
    ...sources.slice(paths.length).map((_, i) => `file:///d/extra-${i}.json`),
  ];
const mockFetchPadded = (paths: string[]) =>
  mockFetch.mockImplementation(pathsPaddedForEveryRequest(paths));
const mockFetchPaddedOnce = (paths: string[]) =>
  mockFetch.mockImplementationOnce(pathsPaddedForEveryRequest(paths));

const originalOS = Platform.OS;
const reverbModels = models.textToSpeech.REVERB as unknown as Record<
  string,
  unknown
>;
const originalDefault = reverbModels.DEFAULT;
const useOS = (os: 'ios' | 'android') => {
  Platform.OS = os;
  reverbModels.DEFAULT =
    os === 'android' ? reverbModels.VULKAN_INT4 : originalDefault;
};

afterEach(() => {
  Platform.OS = originalOS;
  reverbModels.DEFAULT = originalDefault;
});

const REVERB =
  'https://huggingface.co/software-mansion/Reverb-TTS/resolve/v1.0.0';
const CODEC =
  'https://huggingface.co/software-mansion/higgs-audio-v2-tokenizer-ExecuTorch/resolve/v1.0.0';
const TOKENIZER = `${REVERB}/model/tokenizer.json`;
const voiceJson = (name: string) => `${REVERB}/voices/${name}.json`;

const MLX = {
  backbone: `${REVERB}/model/executorch/mlx/int8/reverb_mlx_int8.pte`,
  decoder: `${CODEC}/decoder/coreml/fp16/codec_decoder_coreml_fp16.pte`,
  encoder: `${CODEC}/encoder/coreml/int8/codec_encoder_coreml_int8.pte`,
};
const VULKAN = {
  backbone: `${REVERB}/model/executorch/vulkan/int4/reverb_vulkan_int4.pte`,
  decoder: `${CODEC}/decoder/vulkan/fp16/codec_decoder_vulkan_fp16.pte`,
  encoder: `${CODEC}/encoder/vulkan/int8/codec_encoder_vulkan_int8.pte`,
};
const XNNPACK = {
  backbone: `${REVERB}/model/executorch/xnnpack/int8a8/reverb_xnnpack_8da8w.pte`,
  decoder: `${CODEC}/decoder/xnnpack/fp16/codec_decoder_xnnpack_fp16.pte`,
  encoder: `${CODEC}/encoder/xnnpack/int8/codec_encoder_xnnpack_int8.pte`,
};

const PRESET_VOICES = [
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
];
const ALL_VOICE_JSONS = PRESET_VOICES.map(voiceJson);

const MEGABYTES = 1_000_000;

const WHISPER_SMALL = 'https://huggingface.co/mock/whisper-small';
const TRANSCRIBER = {
  ios: [
    `${WHISPER_SMALL}/mlx/whisper_small.pte`,
    `${WHISPER_SMALL}/mlx/tokenizer.json`,
  ],
  android: [
    `${WHISPER_SMALL}/xnnpack/whisper_small.pte`,
    `${WHISPER_SMALL}/xnnpack/tokenizer.json`,
  ],
};
const SHARED_VAD = 'https://huggingface.co/mock/fsmn-vad/vad.pte';
const TRANSCRIBER_BYTES = {
  ios: 289_455_744 + 2_480_466 + 1_827_808,
  android: 534_980_224 + 2_480_466 + 1_827_808,
};

describe('readAloudSources', () => {
  it('asks for the backbone, decoder, tokenizer and one voice on iOS', () => {
    useOS('ios');
    expect(readAloudSources('pl_male_standard')).toEqual([
      MLX.backbone,
      MLX.decoder,
      TOKENIZER,
      voiceJson('pl_male_standard'),
    ]);
  });

  it('asks for the XNNPACK files on Android, whatever the library default is', () => {
    useOS('android');
    expect(readAloudSources('pl_male_standard')).toEqual([
      XNNPACK.backbone,
      XNNPACK.decoder,
      TOKENIZER,
      voiceJson('pl_male_standard'),
    ]);
  });

  it('never asks for the Vulkan files on Android', () => {
    useOS('android');
    const asked = [
      ...readAloudSources('pl_male_standard'),
      ...readAloudSources('custom:x', true),
    ];
    expect(asked).not.toContain(VULKAN.backbone);
    expect(asked).not.toContain(VULKAN.decoder);
    expect(asked).not.toContain(VULKAN.encoder);
  });
});

describe('readAloudSources for other voices', () => {
  it('asks for the json of the voice that is needed', () => {
    const sources = readAloudSources('en_male_narrator_2');
    expect(sources).toEqual([
      MLX.backbone,
      MLX.decoder,
      TOKENIZER,
      voiceJson('en_male_narrator_2'),
    ]);
  });

  it('asks for no voice json when the voice is a custom one', () => {
    expect(readAloudSources('custom:abc')).toEqual([
      MLX.backbone,
      MLX.decoder,
      TOKENIZER,
    ]);
  });
});

describe('readAloudSources with the encoder', () => {
  it('adds the codec encoder and the voice checker, only when a voice is being created', () => {
    useOS('ios');
    expect(readAloudSources('custom:x')).toEqual([
      MLX.backbone,
      MLX.decoder,
      TOKENIZER,
    ]);
    expect(readAloudSources('custom:x', true)).toEqual([
      MLX.backbone,
      MLX.decoder,
      TOKENIZER,
      XNNPACK.encoder,
      ...TRANSCRIBER.ios,
      SHARED_VAD,
    ]);
  });

  it('checks recordings with multilingual Whisper small on MLX on iOS and XNNPACK on Android', () => {
    useOS('ios');
    expect(readAloudSources('custom:x', true)).toEqual(
      expect.arrayContaining(TRANSCRIBER.ios)
    );
    useOS('android');
    expect(readAloudSources('custom:x', true)).toEqual(
      expect.arrayContaining(TRANSCRIBER.android)
    );
    expect(readAloudSources('custom:x', true).join()).not.toContain('coreml');
  });

  it('encodes on the CPU on iOS, where the Core ML encoder crashed creating a voice', () => {
    useOS('ios');
    expect(readAloudSources('custom:x', true)).not.toContain(MLX.encoder);
  });

  it('encodes with the XNNPACK encoder on Android', () => {
    useOS('android');
    expect(readAloudSources('custom:x', true)).toContain(XNNPACK.encoder);
    expect(readAloudSources('custom:x', true)).not.toContain(VULKAN.encoder);
  });

  it('counts the encoder and the voice checker in the download size only when asked', () => {
    useOS('ios');
    expect(readAloudDownloadBytes(true) - readAloudDownloadBytes()).toBe(
      90 * MEGABYTES + TRANSCRIBER_BYTES.ios
    );
    useOS('android');
    expect(readAloudDownloadBytes(true) - readAloudDownloadBytes()).toBe(
      90 * MEGABYTES + TRANSCRIBER_BYTES.android
    );
  });

  it('is not complete for creation while the voice checker is missing', async () => {
    useOS('ios');
    const withoutChecker = readAloudSources('custom:x', true).filter(
      (source) => !TRANSCRIBER.ios.includes(source)
    );
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      withoutChecker.map((source) => `file:///docs/${fileNameOnDisk(source)}`)
    );
    await expect(isReadAloudDownloaded('custom:x', true)).resolves.toBe(false);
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
    mockFetchPaddedOnce([
      'file:///d/backbone.pte',
      'file:///d/decoder.pte',
      'file:///d/tokenizer.json',
      'file:///d/encoder.pte',
      'file:///d/whisper.pte',
      'file:///d/whisper_tokenizer.json',
      'file:///d/vad.pte',
    ]);
    const model = await localReadAloudModel('custom:x', jest.fn(), true);
    expect(model.modelPaths.codecEncoder).toBe('/d/encoder.pte');
    expect(model.voices).toBeUndefined();
  });
});

describe('readAloudDownloadBytes', () => {
  it('counts the backbone, decoder and small files on iOS', () => {
    useOS('ios');
    expect(readAloudDownloadBytes()).toBe((352 + 84 + 2) * MEGABYTES);
  });

  it('counts the XNNPACK backbone on Android', () => {
    useOS('android');
    expect(readAloudDownloadBytes()).toBe((326 + 84 + 2) * MEGABYTES);
  });
});

describe('the storage check before a download', () => {
  const onDisk = (sources: string[]) =>
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      sources.map((source) => `file:///docs/${fileNameOnDisk(source)}`)
    );

  beforeEach(() => {
    mockEnsureStorage.mockClear();
    useOS('ios');
    mockFetchPadded([
      'file:///d/b.pte',
      'file:///d/d.pte',
      'file:///d/t.json',
      'file:///d/v.json',
    ]);
  });

  it('demands everything when nothing is on disk', async () => {
    onDisk([]);
    await localReadAloudModel('pl_male_standard', jest.fn());
    expect(mockEnsureStorage).toHaveBeenCalledWith((352 + 84 + 2) * MEGABYTES);
  });

  it('demands only what is missing when part of the files are on disk', async () => {
    onDisk([MLX.backbone, TOKENIZER, voiceJson('pl_male_standard')]);
    await localReadAloudModel('pl_male_standard', jest.fn());
    expect(mockEnsureStorage).toHaveBeenCalledWith(84 * MEGABYTES);
  });

  it('demands nothing when every file is on disk', async () => {
    onDisk(readAloudSources('pl_male_standard'));
    await localReadAloudModel('pl_male_standard', jest.fn());
    expect(mockEnsureStorage).not.toHaveBeenCalled();
  });

  it('demands the encoder and the voice checker when only they are missing', async () => {
    onDisk(readAloudSources('custom:x'));
    mockFetchPadded(
      readAloudSources('custom:x', true).map((_, i) => `file:///d/${i}`)
    );
    await localReadAloudModel('custom:x', jest.fn(), true);
    expect(mockEnsureStorage).toHaveBeenCalledWith(
      90 * MEGABYTES + TRANSCRIBER_BYTES.ios
    );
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

  it('counts the model as there when only another language voice is missing', async () => {
    useOS('ios');
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      readAloudSources('custom:x').map(
        (source) => `file:///docs/${fileNameOnDisk(source)}`
      )
    );
    await expect(isReadAloudModelDownloaded()).resolves.toBe(true);
    await expect(isReadAloudDownloaded('pl_male_standard')).resolves.toBe(
      false
    );
  });

  it('does not count the model as there without its backbone', async () => {
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      readAloudSources('custom:x')
        .slice(1)
        .map((source) => `file:///docs/${fileNameOnDisk(source)}`)
    );
    await expect(isReadAloudModelDownloaded()).resolves.toBe(false);
  });
});

describe('localReadAloudModel', () => {
  beforeEach(() => {
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      []
    );
  });

  it('builds a model config of local paths holding only the requested voice', async () => {
    mockFetchPaddedOnce([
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
    expect(mockFetch.mock.lastCall!.slice(1, 5)).toEqual(
      readAloudSources('de_female_standard')
    );
  });

  it('brings every other language voice along, since each is only a few kilobytes', async () => {
    mockFetchPaddedOnce([]);
    await localReadAloudModel('de_female_standard', jest.fn());
    const requested = mockFetch.mock.lastCall!.slice(1);
    const everyVoice = Object.values(
      (models.textToSpeech.REVERB.DEFAULT.voices ?? {}) as Record<
        string,
        string
      >
    );
    expect(everyVoice.length).toBeGreaterThan(1);
    expect(requested).toEqual(expect.arrayContaining(everyVoice));
    expect(new Set(requested).size).toBe(requested.length);
  });

  it('builds a model config without voices for a custom voice', async () => {
    mockFetchPaddedOnce([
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
  it('names every file of the one engine on iOS, both encoders and the voice checker included', () => {
    useOS('ios');
    expect(allReadAloudSources()).toEqual([
      MLX.backbone,
      MLX.decoder,
      MLX.encoder,
      XNNPACK.encoder,
      TOKENIZER,
      ...ALL_VOICE_JSONS,
      ...TRANSCRIBER.ios,
    ]);
  });

  it('keeps the speech detector that dictation shares with the voice checker', () => {
    expect(allReadAloudSources()).not.toContain(SHARED_VAD);
  });

  it('still names the Vulkan files of an earlier download, once each', () => {
    useOS('android');
    expect(allReadAloudSources()).toEqual([
      VULKAN.backbone,
      VULKAN.decoder,
      VULKAN.encoder,
      TOKENIZER,
      ...ALL_VOICE_JSONS,
      XNNPACK.backbone,
      XNNPACK.decoder,
      XNNPACK.encoder,
      ...TRANSCRIBER.android,
    ]);
  });

  it('lists the Vulkan files an earlier download left, though nothing downloads them', () => {
    useOS('android');
    const removed = allReadAloudSources();
    const downloaded = readAloudSources('pl_male_standard', true);
    for (const file of [VULKAN.backbone, VULKAN.decoder, VULKAN.encoder]) {
      expect(removed).toContain(file);
      expect(downloaded).not.toContain(file);
    }
  });

  it('deletes exactly the iOS files through the resource fetcher', async () => {
    useOS('ios');
    await removeReadAloudFiles();
    expect(ExpoResourceFetcher.deleteResources).toHaveBeenLastCalledWith(
      MLX.backbone,
      MLX.decoder,
      MLX.encoder,
      XNNPACK.encoder,
      TOKENIZER,
      ...ALL_VOICE_JSONS,
      ...TRANSCRIBER.ios
    );
  });

  it('deletes exactly the Android files through the resource fetcher', async () => {
    useOS('android');
    await removeReadAloudFiles();
    expect(ExpoResourceFetcher.deleteResources).toHaveBeenLastCalledWith(
      VULKAN.backbone,
      VULKAN.decoder,
      VULKAN.encoder,
      TOKENIZER,
      ...ALL_VOICE_JSONS,
      XNNPACK.backbone,
      XNNPACK.decoder,
      XNNPACK.encoder,
      ...TRANSCRIBER.android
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

describe('the mocked model constants', () => {
  it('rejects a non-positive maximum duration like the library', () => {
    expect(() =>
      speech.partitionReverbText('Hello there.', () => 1, { maxDuration: 0 })
    ).toThrow('maxDuration must be positive');
    expect(() =>
      speech.partitionReverbText('Hello there.', () => 1, { maxDuration: -3 })
    ).toThrow('maxDuration must be positive');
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

describe('a model without a codec encoder', () => {
  const stripped = (model: unknown) => {
    const { codecEncoder: _removed, ...modelPaths } = (
      model as { modelPaths: Record<string, string> }
    ).modelPaths;
    return { ...(model as object), modelPaths };
  };
  const originals = { ...reverbModels };

  beforeEach(() => {
    for (const key of ['DEFAULT', 'VULKAN_INT4', 'XNNPACK_8DA8W']) {
      reverbModels[key] = stripped(originals[key]);
    }
  });

  afterEach(() => {
    Object.assign(reverbModels, originals);
  });

  it.each(['ios', 'android'] as const)(
    'lists only real sources on %s',
    (os) => {
      Platform.OS = os;
      const sources = allReadAloudSources();
      expect(sources.length).toBeGreaterThan(0);
      expect(sources.every((source) => typeof source === 'string')).toBe(true);
    }
  );

  it('removes and measures files without ever seeing an undefined source', async () => {
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      []
    );
    await removeReadAloudFiles();
    const removed = (
      ExpoResourceFetcher.deleteResources as jest.Mock
    ).mock.calls.at(-1)!;
    expect(removed).not.toContain(undefined);
    await expect(readAloudDiskBytes()).resolves.toBe(0);
  });

  it('downloads a custom voice setup without naming an encoder', async () => {
    useOS('ios');
    expect(readAloudSources('custom:x', true)).not.toContain(undefined);
  });
});

describe('the remote size behind the storage check', () => {
  const getSize = ExpoResourceFetcher.getFilesTotalSize as jest.Mock;

  beforeEach(() => {
    mockEnsureStorage.mockClear();
    useOS('ios');
    (ExpoResourceFetcher.listDownloadedFiles as jest.Mock).mockResolvedValue(
      []
    );
    mockFetchPadded([
      'file:///d/b.pte',
      'file:///d/d.pte',
      'file:///d/t.json',
      'file:///d/v.json',
    ]);
  });

  afterEach(() => {
    getSize.mockReset();
    getSize.mockResolvedValue(0);
  });

  it('demands the sizes the server reports when it answers', async () => {
    getSize.mockResolvedValue(10 * MEGABYTES);
    await localReadAloudModel('pl_male_standard', jest.fn());
    expect(mockEnsureStorage).toHaveBeenCalledWith(40 * MEGABYTES);
  });

  it('falls back to the built-in sizes when the server cannot be reached', async () => {
    getSize.mockRejectedValue(new Error('offline'));
    await localReadAloudModel('pl_male_standard', jest.fn());
    expect(mockEnsureStorage).toHaveBeenCalledWith((352 + 84 + 2) * MEGABYTES);
  });

  it('reports the full download size from the server for the shortfall message', async () => {
    getSize.mockResolvedValue(5 * MEGABYTES);
    await expect(remoteReadAloudBytes()).resolves.toBe(15 * MEGABYTES);
    getSize.mockRejectedValue(new Error('offline'));
    await expect(remoteReadAloudBytes()).resolves.toBe(
      readAloudDownloadBytes()
    );
  });
});
