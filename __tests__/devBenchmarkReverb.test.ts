import { createReverbTextToSpeech } from 'react-native-executorch';
import { runReverbPhase } from '../utils/devBenchmark/reverbPhase';
import { REVERB_BENCHMARK_TEXTS } from '../utils/devBenchmark/reverbTexts';
import {
  isReadAloudDownloaded,
  localReadAloudModel,
} from '../utils/read-aloud/readAloudModelFiles';
import { hasReadAloudRam } from '../utils/read-aloud/readAloudSupport';
import { isDeviceOnline } from '../utils/network';
import {
  refuseOnUnsupportedCpu,
  UnsupportedCpuError,
} from '../utils/cpuSupport';

jest.mock('../utils/read-aloud/readAloudModelFiles', () => ({
  isReadAloudDownloaded: jest.fn(),
  localReadAloudModel: jest.fn(),
}));

jest.mock('../utils/read-aloud/readAloudSupport', () => ({
  hasReadAloudRam: jest.fn(),
}));

jest.mock('../utils/network', () => ({ isDeviceOnline: jest.fn() }));

jest.mock('../utils/cpuSupport', () => ({
  ...jest.requireActual('../utils/cpuSupport'),
  refuseOnUnsupportedCpu: jest.fn(),
}));

const GB = 1024 ** 3;
let mockFootprint = 3 * GB;

jest.mock('../modules/memory-probe', () => ({
  memoryMetric: () => 'phys_footprint',
  isMemoryMetricAvailable: () => true,
  memorySampleIntervalMs: () => 5,
  getMemoryFootprintBytes: () => mockFootprint,
}));

const mockCreate = createReverbTextToSpeech as jest.Mock;
const mockDispose = jest.fn();
const mockStop = jest.fn();
const mockSynthesizeCalls: { text: string; options: unknown }[] = [];

const chunksOf = (text: string) => ({
  *[Symbol.asyncIterator]() {
    mockFootprint = 4 * GB;
    yield { duration: text.length / 10, audio: new Float32Array(1) };
  },
});

const reverbModule = (synthesize = chunksOf) => ({
  synthesize: (text: string, options: unknown) => {
    mockSynthesizeCalls.push({ text, options });
    return synthesize(text);
  },
  synthesizeStop: mockStop,
  dispose: mockDispose,
});

const voices = (voice: string) => ({ [voice]: `/voices/${voice}.json` });

beforeEach(() => {
  jest.clearAllMocks();
  mockSynthesizeCalls.length = 0;
  mockFootprint = 3 * GB;
  (hasReadAloudRam as jest.Mock).mockReturnValue(true);
  (refuseOnUnsupportedCpu as jest.Mock).mockResolvedValue(undefined);
  (isReadAloudDownloaded as jest.Mock).mockResolvedValue(true);
  (isDeviceOnline as jest.Mock).mockResolvedValue(true);
  (localReadAloudModel as jest.Mock).mockImplementation(
    async (voice: string) => ({
      name: 'reverb',
      modelPaths: { backbone: 'b', codecDecoder: 'd' },
      tokenizerPath: 't',
      voices: voices(voice),
    })
  );
  mockCreate.mockImplementation(async () => reverbModule());
});

describe('runReverbPhase', () => {
  it('synthesizes every text without playback and records the metrics', async () => {
    const result = await runReverbPhase('Qwen 3 4B');

    expect(result.status).toBe('ok');
    expect(result.chatModel).toBe('Qwen 3 4B');
    expect(result.quality).toBe('balanced');
    expect(result.speed).toBe(1);
    expect(result.memoryMetric).toBe('phys_footprint');
    expect(result.modelLoadMs).toBeGreaterThanOrEqual(0);
    expect(result.memoryBeforeBytes).toBe(3 * GB);
    expect(result.peakMemoryBytes).toBe(4 * GB);
    expect(result.texts.map((text) => text.id)).toEqual(
      REVERB_BENCHMARK_TEXTS.map((text) => text.id)
    );
    for (const text of result.texts) {
      expect(text.error).toBeUndefined();
      expect(text.audioSeconds).toBeGreaterThan(0);
      expect(text.timeToFirstAudioMs).toBeGreaterThanOrEqual(0);
      expect(text.realTimeFactor).toBeCloseTo(
        text.synthesisMs! / 1000 / text.audioSeconds!,
        6
      );
    }
    expect(result.aggregate?.medianRealTimeFactor).not.toBeNull();
    expect(result.aggregate?.audioSeconds).toBeGreaterThan(0);
    expect(mockDispose).toHaveBeenCalledTimes(1);
  });

  it('uses the default voice of each language at 1.0x', async () => {
    await runReverbPhase(null);

    const options = mockSynthesizeCalls.map(
      (call) =>
        call.options as { voice: string; language: string; speed: number }
    );
    expect(new Set(options.map((option) => option.voice))).toEqual(
      new Set(['en_female_narrator', 'pl_male_standard', 'de_female_standard'])
    );
    expect(options.every((option) => option.speed === 1)).toBe(true);
  });

  it('merges the voice files of every language into one module', async () => {
    await runReverbPhase(null);

    const files = mockCreate.mock.calls[0]![0];
    expect(Object.keys(files.voices).sort()).toEqual([
      'de_female_standard',
      'en_female_narrator',
      'pl_male_standard',
    ]);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('records a load failure as an error instead of throwing', async () => {
    mockCreate.mockRejectedValue(new Error('out of memory'));

    const result = await runReverbPhase('Qwen 3 4B');

    expect(result.status).toBe('error');
    expect(result.error).toContain('out of memory');
    expect(result.texts).toEqual([]);
  });

  it('records a failing text and keeps measuring the others', async () => {
    let calls = 0;
    mockCreate.mockImplementation(async () =>
      reverbModule((text) => {
        calls += 1;
        if (calls === 2) throw new Error('synthesis crashed');
        return chunksOf(text);
      })
    );

    const result = await runReverbPhase(null);

    expect(result.status).toBe('error');
    expect(result.texts[1]!.error).toContain('synthesis crashed');
    expect(result.texts[0]!.error).toBeUndefined();
    expect(result.texts).toHaveLength(REVERB_BENCHMARK_TEXTS.length);
    expect(mockDispose).toHaveBeenCalledTimes(1);
  });

  it('is skipped when the files are missing and the device is offline', async () => {
    (isReadAloudDownloaded as jest.Mock).mockResolvedValue(false);
    (isDeviceOnline as jest.Mock).mockResolvedValue(false);

    const result = await runReverbPhase(null);

    expect(result.status).toBe('skipped');
    expect(result.skippedReason).toContain('offline');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('is skipped when the download fails', async () => {
    (isReadAloudDownloaded as jest.Mock).mockResolvedValue(false);
    (localReadAloudModel as jest.Mock).mockRejectedValue(new Error('no space'));

    const result = await runReverbPhase(null);

    expect(result.status).toBe('skipped');
    expect(result.skippedReason).toContain('no space');
  });

  it('is skipped on a device without enough RAM or CPU support', async () => {
    (hasReadAloudRam as jest.Mock).mockReturnValue(false);
    expect((await runReverbPhase(null)).status).toBe('skipped');

    (hasReadAloudRam as jest.Mock).mockReturnValue(true);
    (refuseOnUnsupportedCpu as jest.Mock).mockRejectedValue(
      new UnsupportedCpuError()
    );
    expect((await runReverbPhase(null)).status).toBe('skipped');
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
