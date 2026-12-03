import { Platform } from 'react-native';
import {
  createReverbTextToSpeech,
  type ReverbDefaultVoiceName,
  type ReverbTextToSpeech,
  type ReverbTtsModel,
} from 'react-native-executorch';
import {
  DEFAULT_READ_ALOUD_QUALITY,
  DEFAULT_READ_ALOUD_SPEED,
  READ_ALOUD_QUALITY_STEPS,
  READ_ALOUD_VOICES,
  REVERB_MAX_CHUNK_SECONDS,
  type ReadAloudQuality,
} from '../../constants/read-aloud';
import {
  getMemoryFootprintBytes,
  memoryMetric,
} from '../../modules/memory-probe';
import { isUnsupportedCpuError, refuseOnUnsupportedCpu } from '../cpuSupport';
import { createMemoryTracker } from '../memoryTracker';
import { isDeviceOnline } from '../network';
import { effectiveReadAloudQuality } from '../read-aloud/readAloudDelivery';
import {
  isReadAloudDownloaded,
  localReadAloudModel,
} from '../read-aloud/readAloudModelFiles';
import { hasReadAloudRam } from '../read-aloud/readAloudSupport';
import { splitSpeechOpener } from '../read-aloud/speechOpener';
import { median } from './report';
import {
  REVERB_BENCHMARK_TEXTS,
  type ReverbBenchmarkText,
} from './reverbTexts';
import type { ReverbAggregate, ReverbResult, ReverbTextResult } from './types';

const MS_PER_SECOND = 1000;
const TEXT_TIMEOUT_MS = 180_000;

type ReverbModule = ReverbTextToSpeech<ReverbDefaultVoiceName>;
type ReverbFiles = ReverbTtsModel<ReverbDefaultVoiceName>;

const elapsedSince = (startedAt: number): number =>
  Math.round(performance.now() - startedAt);

const benchmarkQuality = () =>
  effectiveReadAloudQuality(Platform.OS, DEFAULT_READ_ALOUD_QUALITY, {});

export const startingReverbResult = (
  chatModel: string | null
): ReverbResult => ({
  status: 'running',
  chatModel,
  quality: benchmarkQuality(),
  speed: DEFAULT_READ_ALOUD_SPEED,
  memoryMetric: memoryMetric(),
  texts: [],
});

const skipped = (base: ReverbResult, reason: string): ReverbResult => ({
  ...base,
  status: 'skipped',
  skippedReason: reason,
});

const failed = (base: ReverbResult, error: unknown): ReverbResult => ({
  ...base,
  status: 'error',
  error: String(error),
});

const voiceOf = (item: ReverbBenchmarkText): ReverbDefaultVoiceName =>
  READ_ALOUD_VOICES[item.language];

const benchmarkVoices = (): ReverbDefaultVoiceName[] => [
  ...new Set(REVERB_BENCHMARK_TEXTS.map(voiceOf)),
];

const allFilesDownloaded = async (): Promise<boolean> => {
  const downloaded = await Promise.all(
    benchmarkVoices().map((voice) => isReadAloudDownloaded(voice))
  );
  return downloaded.every(Boolean);
};

const fetchFiles = async (): Promise<ReverbFiles> => {
  const [first, ...others] = await Promise.all(
    benchmarkVoices().map((voice) => localReadAloudModel(voice, () => {}))
  );
  return {
    ...first!,
    voices: Object.assign(
      {},
      first!.voices,
      ...others.map((model) => model.voices)
    ),
  };
};

const synthesizeText = async (
  module: ReverbModule,
  item: ReverbBenchmarkText,
  quality: ReadAloudQuality
): Promise<ReverbTextResult> => {
  const voice = voiceOf(item);
  const { opener, rest } = splitSpeechOpener(item.text);
  const segments = rest ? [opener, rest] : [opener];
  const result: ReverbTextResult = {
    id: item.id,
    language: item.language,
    voice,
    characters: item.text.length,
    chunks: 0,
    timeToFirstAudioMs: null,
    synthesisMs: null,
    audioSeconds: null,
    realTimeFactor: null,
  };
  const timeout = setTimeout(() => module.synthesizeStop(), TEXT_TIMEOUT_MS);
  const startedAt = performance.now();
  let audioSeconds = 0;
  try {
    for (const segment of segments) {
      for await (const chunk of module.synthesize(segment, {
        voice,
        language: item.language,
        speed: DEFAULT_READ_ALOUD_SPEED,
        sampling: {
          steps: READ_ALOUD_QUALITY_STEPS[quality],
        },
        maxChunkDuration: REVERB_MAX_CHUNK_SECONDS,
      })) {
        result.chunks += 1;
        audioSeconds += chunk.duration;
        result.timeToFirstAudioMs ??= elapsedSince(startedAt);
      }
    }
    result.synthesisMs = elapsedSince(startedAt);
    if (result.chunks === 0 || audioSeconds <= 0) {
      result.error = 'no audio was produced';
      return result;
    }
    result.audioSeconds = audioSeconds;
    result.realTimeFactor = result.synthesisMs / MS_PER_SECOND / audioSeconds;
  } catch (error) {
    result.error = String(error);
  } finally {
    clearTimeout(timeout);
  }
  return result;
};

const finite = (values: (number | null)[]): number[] =>
  values.filter((value): value is number => value !== null);

export const reverbAggregate = (texts: ReverbTextResult[]): ReverbAggregate => {
  const measured = texts.filter((text) => text.realTimeFactor !== null);
  const synthesisMs = measured.reduce(
    (total, text) => total + (text.synthesisMs ?? 0),
    0
  );
  const audioSeconds = measured.reduce(
    (total, text) => total + (text.audioSeconds ?? 0),
    0
  );
  return {
    synthesisMs,
    audioSeconds,
    realTimeFactor:
      audioSeconds > 0 ? synthesisMs / MS_PER_SECOND / audioSeconds : null,
    medianRealTimeFactor: median(finite(texts.map((t) => t.realTimeFactor))),
    medianTimeToFirstAudioMs: median(
      finite(texts.map((t) => t.timeToFirstAudioMs))
    ),
  };
};

const prepareFiles = async (
  base: ReverbResult
): Promise<ReverbFiles | ReverbResult> => {
  if (!hasReadAloudRam()) {
    return skipped(base, 'the device has too little RAM for read aloud');
  }
  try {
    await refuseOnUnsupportedCpu();
  } catch (error) {
    if (isUnsupportedCpuError(error)) return skipped(base, error.message);
    return failed(base, error);
  }
  if (!(await allFilesDownloaded()) && !(await isDeviceOnline())) {
    return skipped(
      base,
      'the Reverb files are missing and the device is offline'
    );
  }
  try {
    return await fetchFiles();
  } catch (error) {
    return skipped(
      base,
      `the Reverb files could not be downloaded: ${String(error)}`
    );
  }
};

const isResult = (value: ReverbFiles | ReverbResult): value is ReverbResult =>
  'status' in value;

export const runReverbPhase = async (
  chatModel: string | null
): Promise<ReverbResult> => {
  const base = startingReverbResult(chatModel);
  const quality = benchmarkQuality();
  let peak = 0;
  const tracker = createMemoryTracker((bytes) => {
    if (bytes > peak) peak = bytes;
  });
  const memoryBeforeBytes = getMemoryFootprintBytes();
  tracker.start();
  let module: ReverbModule | null = null;
  try {
    const files = await prepareFiles(base);
    if (isResult(files)) return files;
    const loadStartedAt = performance.now();
    module = await createReverbTextToSpeech(files);
    const modelLoadMs = elapsedSince(loadStartedAt);
    const texts: ReverbTextResult[] = [];
    for (const item of REVERB_BENCHMARK_TEXTS) {
      texts.push(await synthesizeText(module, item, quality));
    }
    tracker.stop();
    const errors = texts.filter((text) => text.error);
    return {
      ...base,
      status: errors.length > 0 ? 'error' : 'ok',
      ...(errors.length > 0 && {
        error: errors.map((text) => `${text.id}: ${text.error}`).join('; '),
      }),
      modelLoadMs,
      memoryBeforeBytes,
      peakMemoryBytes: peak > 0 ? peak : null,
      texts,
      aggregate: reverbAggregate(texts),
    };
  } catch (error) {
    tracker.stop();
    return {
      ...failed(base, error),
      memoryBeforeBytes,
      peakMemoryBytes: peak > 0 ? peak : null,
    };
  } finally {
    tracker.stop();
    try {
      module?.dispose();
    } catch (error) {
      console.warn(`Dev benchmark could not release Reverb ${String(error)}`);
    }
  }
};
