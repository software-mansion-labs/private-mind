import { AppState } from 'react-native';
import Toast from 'react-native-toast-message';
import { AudioManager } from 'react-native-audio-api';
import { createReverbTextToSpeech } from 'react-native-executorch';
import { holdBackgroundUtilityUntil, useLLMStore } from '../store/llmStore';
import { useReadAloudStore } from '../store/readAloudStore';
import { useSTTStore } from '../store/sttStore';
import {
  READ_ALOUD_PREVIEW_SLOT,
  READ_ALOUD_QUALITY_STEPS,
  READ_ALOUD_WIND_DOWN_TIMEOUT_MS,
  REVERB_MAX_CHUNK_SECONDS,
} from '../constants/read-aloud';
import {
  READ_ALOUD_BUSY_MESSAGE,
  READ_ALOUD_FAILED_MESSAGE,
  READ_ALOUD_SLOW_NOTICE_MESSAGE,
} from '../constants/copy/read-aloud';
import { saveCustomVoice } from '../utils/read-aloud/custom-voice/customVoices';
import { useSettingsStore } from '../store/settingsStore';
import { createPcmPlayer } from '../utils/read-aloud/pcmPlayer';
import { pauseModelDownloadsWhile } from '../store/modelStore';
import {
  cancelReadAloudFetch,
  isReadAloudDownloaded,
  isReadAloudModelDownloaded,
  localReadAloudModel,
} from '../utils/read-aloud/readAloudModelFiles';
import type { ReadAloudPlan } from '../utils/read-aloud/readAloudPlan';
import { loadVoiceReference } from '../utils/read-aloud/readAloudVoiceReference';
import { tryEstimateChunkSeconds } from '../utils/read-aloud/estimateSpeechSeconds';
import {
  refuseOnUnsupportedCpu,
  UnsupportedCpuError,
} from '../utils/cpuSupport';
import { UNSUPPORTED_CPU_REFUSAL } from '../constants/cpu-support';
import { ongoingSpeechSynthesis } from '../utils/read-aloud/speechSynthesisGate';

jest.mock('../utils/cpuSupport', () => ({
  ...jest.requireActual('../utils/cpuSupport'),
  refuseOnUnsupportedCpu: jest.fn(async () => undefined),
}));

jest.mock('../store/llmStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    holdBackgroundUtilityUntil: jest.fn(),
    useLLMStore: create(() => ({
      isGenerating: false,
      isProcessingPrompt: false,
      isBenchmarking: false,
      isLoading: false,
      isUtilityGenerating: false,
    })),
  };
});

jest.mock('../store/sttStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useSTTStore: create((set: any, get: any) => ({
      audioSessionOwner: 0,
      isDictating: false,
      setDictating: (isDictating: boolean) => set({ isDictating }),
      claimAudioSession: () => {
        const claim = get().audioSessionOwner + 1;
        set({ audioSessionOwner: claim });
        return claim;
      },
    })),
  };
});

jest.mock('../store/modelStore', () => ({
  pauseModelDownloadsWhile: jest.fn(async (work: () => Promise<unknown>) =>
    work()
  ),
}));

jest.mock('../utils/read-aloud/readAloudVoiceReference', () => ({
  loadVoiceReference: jest.fn(async () => null),
}));

jest.mock('../utils/read-aloud/estimateSpeechSeconds', () => {
  const actual = jest.requireActual(
    '../utils/read-aloud/estimateSpeechSeconds'
  );
  return { ...actual, tryEstimateChunkSeconds: jest.fn() };
});

jest.mock('../utils/read-aloud/pcmPlayer', () => ({
  createPcmPlayer: jest.fn(),
}));

jest.mock('../utils/read-aloud/readAloudModelFiles', () => ({
  cancelReadAloudFetch: jest.fn(async () => 'landed'),
  isReadAloudDownloaded: jest.fn(async () => true),
  isReadAloudModelDownloaded: jest.fn(async () => true),
  localReadAloudModel: jest.fn(async () => ({ name: 'reverb' })),
  readAloudDownloadBytes: jest.fn(() => 400_000_000),
  remoteReadAloudBytes: jest.fn(async () => 400_000_000),
}));

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

const PLAN: ReadAloudPlan = {
  text: 'Hello there.',
  language: 'en',
  voice: 'en_female_narrator',
};

interface ChunkMeta {
  chunkIndex: number;
  totalChunks: number;
  duration: number;
}

const SINGLE_CHUNK: ChunkMeta = { chunkIndex: 0, totalChunks: 1, duration: 1 };

interface FakeRun {
  module: {
    synthesize: jest.Mock;
    synthesizeStop: jest.Mock;
    dispose: jest.Mock;
  };
  deliver: (audio?: Float32Array, meta?: ChunkMeta) => Promise<void>;
  end: () => Promise<void>;
  generatorFinished: () => boolean;
}

const fakeRun = (): FakeRun => {
  type Delivery = { audio: Float32Array; meta: ChunkMeta } | null;
  const waiting: ((chunk: Delivery) => void)[] = [];
  let finished = false;
  const nextChunk = () =>
    new Promise<Delivery>((resolve) => waiting.push(resolve));

  const module = {
    synthesize: jest.fn(async function* () {
      try {
        for (;;) {
          const chunk = await nextChunk();
          if (!chunk) return;
          yield { audio: chunk.audio, sampleRate: 24000, ...chunk.meta };
        }
      } finally {
        finished = true;
      }
    }),
    synthesizeStop: jest.fn(),
    dispose: jest.fn(),
  };

  return {
    module,
    deliver: async (audio = new Float32Array([0.1]), meta = SINGLE_CHUNK) => {
      await flush();
      waiting.shift()?.({ audio, meta });
      await flush();
    },
    end: async () => {
      await flush();
      waiting.shift()?.(null);
      await flush();
    },
    generatorFinished: () => finished,
  };
};

const fakePlayer = () => {
  let release!: () => void;
  const drained = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    enqueue: jest.fn(),
    elapsedSeconds: jest.fn(() => 0),
    finish: jest.fn(() => drained),
    pause: jest.fn(async () => {}),
    resume: jest.fn(async () => {}),
    stop: jest.fn(async () => release()),
    finishPlayback: () => release(),
  };
};

const pendingDownload = () => {
  (isReadAloudDownloaded as jest.Mock).mockResolvedValue(false);
  (isReadAloudModelDownloaded as jest.Mock).mockResolvedValue(false);
  const download = {
    finish: (() => {}) as (model: unknown) => void,
    report: (() => {}) as (progress: number) => void,
  };
  (localReadAloudModel as jest.Mock).mockImplementationOnce(
    (_voice: string, onProgress: (progress: number) => void) => {
      download.report = onProgress;
      return new Promise((resolve) => {
        download.finish = resolve;
      });
    }
  );
  return download;
};

let appStateHandler: ((state: string) => void) | null = null;
const mockCreate = createReverbTextToSpeech as jest.Mock;
const mockPlayer = createPcmPlayer as jest.Mock;

const store = () => useReadAloudStore.getState();

beforeEach(() => {
  jest.clearAllMocks();
  appStateHandler = null;
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _type: string,
    handler: (state: string) => void
  ) => {
    appStateHandler = handler;
    return { remove: jest.fn() };
  }) as never);
  useReadAloudStore.setState({ creatingVoice: false });
  useReadAloudStore.getState().forgetVoiceFiles();
  useLLMStore.setState({
    isGenerating: false,
    isProcessingPrompt: false,
    isBenchmarking: false,
    isLoading: false,
    isUtilityGenerating: false,
  });
  useSettingsStore.setState({
    readAloudSpeed: 1,
    readAloudQuality: 'balanced',
    readAloudVoices: {},
    readAloudSpeedByConfig: {},
    readAloudSlowNoticeShown: false,
    readAloudTooSlowNoticeShown: false,
    readAloudUseAnyway: false,
  });
  (isReadAloudDownloaded as jest.Mock).mockResolvedValue(true);
  (isReadAloudModelDownloaded as jest.Mock).mockResolvedValue(true);
  (tryEstimateChunkSeconds as jest.Mock).mockImplementation(
    jest.requireActual('../utils/read-aloud/estimateSpeechSeconds')
      .tryEstimateChunkSeconds
  );
});

afterEach(async () => {
  await store().stop();
});

describe('reading with a custom voice', () => {
  const CODES = BigInt64Array.from(
    new Array(16).fill(0).map((_, i) => BigInt(i))
  );

  it('hands the restored voice object to the synthesis', async () => {
    await saveCustomVoice(
      { id: 'mine', name: 'Mine', language: 'en' },
      { codes: CODES, transcript: 'Hello.', language: 'en', speechFrames: 12 }
    );
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());

    const reading = store().toggle(7, { ...PLAN, voice: 'custom:mine' });
    await flush();
    await flush();

    const options = run.module.synthesize.mock.calls[0][1];
    expect(options.voice.codes).toBeInstanceOf(BigInt64Array);
    expect(Array.from(options.voice.codes)).toEqual(Array.from(CODES));
    expect(options.voice.transcript).toBe('Hello.');

    const stopping = store().stop();
    await run.deliver();
    await Promise.all([stopping, reading]);
  });

  it('forgets a custom voice whose file is gone and says the reading failed', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    useSettingsStore.setState({ readAloudVoices: { en: 'custom:gone' } });

    await store().toggle(7, { ...PLAN, voice: 'custom:gone' });

    expect(useSettingsStore.getState().readAloudVoices).toEqual({});
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: READ_ALOUD_FAILED_MESSAGE })
    );
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('does not start while a voice is being created', async () => {
    store().setCreatingVoice(true);
    await store().toggle(7, PLAN);
    store().setCreatingVoice(false);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: READ_ALOUD_BUSY_MESSAGE })
    );
  });
});

describe('reading on a CPU the model cannot run on', () => {
  it('builds no module, downloads nothing and says why', async () => {
    (refuseOnUnsupportedCpu as jest.Mock).mockRejectedValueOnce(
      new UnsupportedCpuError()
    );
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    await store().toggle(7, PLAN);

    expect(mockCreate).not.toHaveBeenCalled();
    expect(isReadAloudDownloaded).not.toHaveBeenCalled();
    expect(localReadAloudModel).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: UNSUPPORTED_CPU_REFUSAL })
    );
    expect(Toast.show).not.toHaveBeenCalledWith(
      expect.objectContaining({ text1: READ_ALOUD_FAILED_MESSAGE })
    );
  });
});

describe('previewing a voice', () => {
  const preview = (voice: string): ReadAloudPlan => ({
    text: 'Hello.',
    language: 'en',
    voice,
  });

  it('stops the preview of the same voice when it is tapped again', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());

    const reading = store().toggle(
      READ_ALOUD_PREVIEW_SLOT,
      preview('en_male_angry')
    );
    await run.deliver();
    expect(store().voice).toBe('en_male_angry');

    const stopping = store().toggle(
      READ_ALOUD_PREVIEW_SLOT,
      preview('en_male_angry')
    );
    expect(store().phase).toBe('idle');
    await run.deliver();
    await Promise.all([stopping, reading]);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('replaces the preview of another voice instead of stopping', async () => {
    const first = fakeRun();
    const second = fakeRun();
    mockCreate
      .mockResolvedValueOnce(first.module)
      .mockResolvedValueOnce(second.module);
    mockPlayer.mockImplementation(() => fakePlayer());

    const firstReading = store().toggle(
      READ_ALOUD_PREVIEW_SLOT,
      preview('en_male_angry')
    );
    await first.deliver();
    const secondReading = store().toggle(
      READ_ALOUD_PREVIEW_SLOT,
      preview('en_female_whisper')
    );
    await flush();
    expect(store().voice).toBe('en_female_whisper');
    expect(store().phase).toBe('preparing');

    await first.deliver();
    await flush();
    await flush();
    await second.deliver();
    const stopping = store().stop();
    await second.deliver();
    await Promise.all([stopping, firstReading, secondReading]);
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it('tells the owner when a model is busy instead of doing nothing', async () => {
    useLLMStore.setState({ isGenerating: true });
    await store().toggle(READ_ALOUD_PREVIEW_SLOT, preview('en_male_angry'));
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: READ_ALOUD_BUSY_MESSAGE })
    );
  });
});

describe('a reading whose settings change while its model loads', () => {
  it('uses and labels the settings it started with', async () => {
    let finishLoading!: (module: unknown) => void;
    mockCreate.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishLoading = resolve;
        })
    );
    const run = fakeRun();
    const player = fakePlayer();
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await flush();
    useSettingsStore.setState({
      readAloudSpeed: 1.5,
      readAloudQuality: 'best',
    });
    finishLoading(run.module);
    await run.deliver(new Float32Array([0.1]), SINGLE_CHUNK);
    await run.end();
    player.finishPlayback();
    await reading;

    const options = run.module.synthesize.mock.calls[0][1];
    expect(options.speed).toBe(1);
    expect(options.sampling.steps).toBe(6);
    expect(store().phase).toBe('finished');
    mockCreate.mockClear();
    await store().replay();
    expect(store().phase).toBe('idle');
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe('reading with the chosen speed and quality', () => {
  it('hands the stored speed and the steps of the stored quality to the synthesis', async () => {
    useSettingsStore.setState({
      readAloudSpeed: 1.5,
      readAloudQuality: 'best',
    });
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());

    const reading = store().toggle(7, PLAN);
    await flush();
    expect(run.module.synthesize).toHaveBeenCalledWith(
      PLAN.text,
      expect.objectContaining({ speed: 1.5, sampling: { steps: 8 } })
    );

    const stopping = store().stop();
    await run.deliver();
    await Promise.all([stopping, reading]);
  });
});

describe('cutting the speech into chunks', () => {
  it('asks the synthesis for chunks no longer than the playback estimate assumes', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());

    const reading = store().toggle(7, PLAN);
    await flush();
    expect(run.module.synthesize).toHaveBeenCalledWith(
      PLAN.text,
      expect.objectContaining({ maxChunkDuration: REVERB_MAX_CHUNK_SECONDS })
    );

    const stopping = store().stop();
    await run.deliver();
    await Promise.all([stopping, reading]);
  });
});

describe('reading the next answer with the same voice', () => {
  const readToEnd = async (messageId: number) => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValueOnce(run.module);
    mockPlayer.mockReturnValueOnce(player);
    const reading = store().toggle(messageId, PLAN);
    await flush();
    await run.deliver();
    await run.end();
    player.finishPlayback();
    await reading;
  };

  it('skips the file check it already did for the previous answer', async () => {
    await readToEnd(7);
    await readToEnd(8);

    expect(isReadAloudDownloaded).toHaveBeenCalledTimes(1);
    expect(localReadAloudModel).toHaveBeenCalledTimes(1);
    expect(store().phase).toBe('finished');
  });

  it('checks the files again once the voice model was removed', async () => {
    await readToEnd(7);
    store().forgetVoiceFiles();
    await readToEnd(8);

    expect(isReadAloudDownloaded).toHaveBeenCalledTimes(2);
  });
});

describe('the conversation digest that follows an answer', () => {
  const heldDigest = () => {
    const calls = jest.mocked(holdBackgroundUtilityUntil).mock.calls;
    return calls[calls.length - 1]![0];
  };

  const settled = async (hold: Promise<unknown>) => {
    let done = false;
    void hold.then(() => {
      done = true;
    });
    await flush();
    return done;
  };

  it('waits until the reading is audible, so the speech model loads without sharing the GPU', async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);

    const reading = store().toggle(7, PLAN);
    const hold = heldDigest();
    await flush();
    expect(await settled(hold)).toBe(false);

    await run.deliver();
    expect(store().phase).toBe('speaking');
    expect(await settled(hold)).toBe(true);

    await run.end();
    player.finishPlayback();
    await reading;
  });

  it('is let go when the reading is stopped before it made a sound', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());

    const reading = store().toggle(7, PLAN);
    const hold = heldDigest();
    await flush();

    const stopping = store().stop();
    await run.end();
    await stopping;
    await reading;

    expect(await settled(hold)).toBe(true);
  });
});

describe('reading an answer aloud', () => {
  it('speaks the chunks as they arrive and releases the model when it is done', async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);

    const reading = store().toggle(7, PLAN);
    await flush();
    expect(store().messageId).toBe(7);
    expect(store().phase).toBe('preparing');
    expect(run.module.synthesize).toHaveBeenCalledWith(PLAN.text, {
      voice: PLAN.voice,
      language: PLAN.language,
      speed: 1,
      sampling: { steps: 6 },
      maxChunkDuration: REVERB_MAX_CHUNK_SECONDS,
    });

    await run.deliver();
    expect(store().phase).toBe('speaking');
    expect(player.enqueue).toHaveBeenCalledTimes(1);

    await run.deliver();
    expect(player.enqueue).toHaveBeenCalledTimes(2);

    await run.end();
    expect(player.finish).toHaveBeenCalled();
    expect(run.module.dispose).not.toHaveBeenCalled();

    player.finishPlayback();
    await reading;

    expect(run.module.dispose).toHaveBeenCalledTimes(1);
    expect(store().phase).toBe('finished');
    expect(store().messageId).toBe(7);
  });

  it('stops when the same message is tapped again and frees the model after the running chunk', async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);

    const reading = store().toggle(7, PLAN);
    await run.deliver();

    const stopping = store().toggle(7, PLAN);
    expect(store().phase).toBe('idle');
    expect(player.stop).toHaveBeenCalled();
    expect(run.module.synthesizeStop).toHaveBeenCalled();

    await run.deliver();
    await Promise.all([stopping, reading]);

    expect(run.generatorFinished()).toBe(true);
    expect(run.module.dispose).toHaveBeenCalledTimes(1);
    expect(player.enqueue).toHaveBeenCalledTimes(1);
  });

  it('does not start the next synthesis before the previous one has ended', async () => {
    const first = fakeRun();
    const second = fakeRun();
    mockCreate
      .mockResolvedValueOnce(first.module)
      .mockResolvedValueOnce(second.module);
    mockPlayer.mockImplementation(() => fakePlayer());

    const firstReading = store().toggle(1, PLAN);
    await first.deliver();

    const secondReading = store().toggle(2, PLAN);
    await flush();
    expect(store().messageId).toBe(2);
    expect(second.module.synthesize).not.toHaveBeenCalled();
    expect(mockCreate).toHaveBeenCalledTimes(1);

    await first.deliver();
    await flush();
    await flush();
    expect(first.module.dispose).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(second.module.synthesize).toHaveBeenCalledTimes(1);

    await second.deliver();
    expect(store().phase).toBe('speaking');
    const stopping = store().stop();
    await second.deliver();
    await Promise.all([stopping, firstReading, secondReading]);
    expect(second.module.dispose).toHaveBeenCalledTimes(1);
  });

  it('never starts while the chat model is generating or being benchmarked', async () => {
    useLLMStore.setState({ isGenerating: true });
    await store().toggle(7, PLAN);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(store().phase).toBe('idle');

    useLLMStore.setState({ isGenerating: false, isBenchmarking: true });
    await store().toggle(7, PLAN);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('stops when the chat model starts generating', async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);

    const reading = store().toggle(7, PLAN);
    await run.deliver();
    useLLMStore.setState({ isGenerating: true });
    expect(store().phase).toBe('idle');
    expect(player.stop).toHaveBeenCalled();

    await run.deliver();
    await reading;
    expect(run.module.dispose).toHaveBeenCalledTimes(1);
  });

  it('stops when the app goes to the background', async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);

    const reading = store().toggle(7, PLAN);
    await run.deliver();
    appStateHandler?.('inactive');
    expect(store().phase).toBe('speaking');
    appStateHandler?.('background');
    expect(store().phase).toBe('idle');

    await run.deliver();
    await reading;
    expect(run.module.dispose).toHaveBeenCalledTimes(1);
    expect(Toast.show).not.toHaveBeenCalled();
  });

  it('stops when dictation claims the audio session', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());

    const reading = store().toggle(7, PLAN);
    await run.deliver();
    useSTTStore.getState().claimAudioSession();
    expect(store().phase).toBe('idle');

    await run.deliver();
    await reading;
  });

  it('refuses to start while the user is dictating', async () => {
    useSTTStore.getState().setDictating(true);

    await store().toggle(7, PLAN);

    expect(mockCreate).not.toHaveBeenCalled();
    expect(store().phase).toBe('idle');
    useSTTStore.getState().setDictating(false);
  });

  it('stops as soon as dictation starts', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());

    const reading = store().toggle(7, PLAN);
    await run.deliver();
    useSTTStore.getState().setDictating(true);
    expect(store().phase).toBe('idle');

    await run.deliver();
    await reading;
    useSTTStore.getState().setDictating(false);
  });

  it('shows download progress and keeps downloading when the reading is stopped', async () => {
    const download = pendingDownload();

    const reading = store().toggle(7, PLAN);
    await flush();
    expect(store().phase).toBe('downloading');
    download.report(0.4);
    expect(store().downloadProgress).toBe(0.4);

    await store().toggle(7, PLAN);
    await reading;
    expect(store().phase).toBe('idle');
    expect(cancelReadAloudFetch).not.toHaveBeenCalled();

    download.finish({ name: 'reverb' });
    await flush();
    expect(Toast.show).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('keeps downloading when a new message interrupts, and the next reading picks it up', async () => {
    const download = pendingDownload();
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);

    const interrupted = store().toggle(7, PLAN);
    await flush();
    download.report(0.3);
    useLLMStore.setState({ isGenerating: true });
    await interrupted;
    expect(store().phase).toBe('idle');
    download.report(0.6);
    useLLMStore.setState({ isGenerating: false });

    const next = store().toggle(8, PLAN);
    await flush();
    expect(store().phase).toBe('downloading');
    expect(store().downloadProgress).toBe(0.6);

    download.finish({ name: 'reverb' });
    await flush();
    await flush();
    expect(localReadAloudModel).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    await run.deliver();
    await run.end();
    player.finishPlayback();
    await next;
    expect(store().phase).toBe('finished');
  });

  it('tells the user when something goes wrong and returns to idle', async () => {
    mockCreate.mockRejectedValue(new Error('boom'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    await store().toggle(7, PLAN);

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'defaultToast' })
    );
    expect(store().phase).toBe('idle');
  });

  it('disposes a model that finished loading after the user stopped', async () => {
    const run = fakeRun();
    let finishLoading!: (module: unknown) => void;
    mockCreate.mockReturnValue(
      new Promise((resolve) => {
        finishLoading = resolve;
      })
    );

    const reading = store().toggle(7, PLAN);
    await flush();
    const stopping = store().toggle(7, PLAN);
    finishLoading(run.module);
    await Promise.all([stopping, reading]);

    expect(run.module.synthesize).not.toHaveBeenCalled();
  });
});

describe('pausing a reading', () => {
  const startSpeaking = async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await run.deliver();
    return { run, player, reading };
  };

  const stopAndDrain = async (run: FakeRun, reading: Promise<void>) => {
    const stopping = store().stop();
    await run.deliver();
    await Promise.all([stopping, reading]);
  };

  it('goes from speaking to paused and back, pausing and resuming the player', async () => {
    const { run, player, reading } = await startSpeaking();

    await store().pause();
    expect(store().phase).toBe('paused');
    expect(player.pause).toHaveBeenCalledTimes(1);

    await store().resume();
    expect(store().phase).toBe('speaking');
    expect(player.resume).toHaveBeenCalledTimes(1);

    await stopAndDrain(run, reading);
  });

  it('keeps buffering synthesized chunks while paused', async () => {
    const { run, player, reading } = await startSpeaking();

    await store().pause();
    await run.deliver();

    expect(player.enqueue).toHaveBeenCalledTimes(2);
    expect(store().phase).toBe('paused');

    await stopAndDrain(run, reading);
  });

  it('stops a paused reading', async () => {
    const { run, player, reading } = await startSpeaking();
    await store().pause();

    const stopping = store().stop();

    expect(store().phase).toBe('idle');
    expect(store().messageId).toBeNull();
    expect(player.stop).toHaveBeenCalled();
    await run.deliver();
    await Promise.all([stopping, reading]);
    expect(run.module.dispose).toHaveBeenCalledTimes(1);
  });

  it('stops a paused reading when its own message is tapped', async () => {
    const { run, reading } = await startSpeaking();
    await store().pause();

    const stopping = store().toggle(7, PLAN);

    expect(store().phase).toBe('idle');
    await run.deliver();
    await Promise.all([stopping, reading]);
  });

  it('ignores pause and resume when nothing is speaking', async () => {
    await store().pause();
    await store().resume();
    expect(store().phase).toBe('idle');

    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await flush();
    expect(store().phase).toBe('preparing');

    await store().pause();
    expect(store().phase).toBe('preparing');
    expect(player.pause).not.toHaveBeenCalled();

    await run.deliver();
    await store().resume();
    expect(store().phase).toBe('speaking');
    expect(player.resume).not.toHaveBeenCalled();

    await stopAndDrain(run, reading);
  });

  it('ignores a second pause', async () => {
    const { run, player, reading } = await startSpeaking();
    await store().pause();
    await store().pause();
    expect(player.pause).toHaveBeenCalledTimes(1);
    await stopAndDrain(run, reading);
  });

  describe('every interruption still ends a paused reading', () => {
    const interruptions: [string, () => void][] = [
      [
        'the chat model starts generating',
        () => useLLMStore.setState({ isGenerating: true }),
      ],
      [
        'the chat model starts processing a prompt',
        () => useLLMStore.setState({ isProcessingPrompt: true }),
      ],
      [
        'a benchmark starts',
        () => useLLMStore.setState({ isBenchmarking: true }),
      ],
      [
        'a model starts loading',
        () => useLLMStore.setState({ isLoading: true }),
      ],
      ['dictation starts', () => useSTTStore.getState().setDictating(true)],
      [
        'dictation claims the audio session',
        () => {
          useSTTStore.getState().claimAudioSession();
        },
      ],
      ['the app goes to the background', () => appStateHandler?.('background')],
    ];

    it.each(interruptions)('when %s', async (_name, interrupt) => {
      const { run, player, reading } = await startSpeaking();
      await store().pause();

      interrupt();

      expect(store().phase).toBe('idle');
      expect(player.stop).toHaveBeenCalled();
      await run.deliver();
      await reading;
      useSTTStore.getState().setDictating(false);
    });

    it('when another reading is asked for while a voice is being created', async () => {
      const { run, reading } = await startSpeaking();
      await store().pause();

      store().setCreatingVoice(true);
      await store().toggle(READ_ALOUD_PREVIEW_SLOT, PLAN);
      store().setCreatingVoice(false);

      expect(store().phase).toBe('idle');
      await run.deliver();
      await reading;
    });
  });
});

describe('opening with a short first chunk', () => {
  const LONG: ReadAloudPlan = {
    ...PLAN,
    text: 'The first sentence is short and clear. The second one is a bit longer than that. A third sentence follows after that, with a few more words to say.',
  };

  const startLong = () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, LONG);
    return { run, player, reading };
  };

  it('synthesizes the opener alone first and the remainder after it', async () => {
    const { run, player, reading } = startLong();
    await flush();
    expect(run.module.synthesize).toHaveBeenCalledTimes(1);
    const opener = run.module.synthesize.mock.calls[0][0];
    expect(opener.length).toBeLessThan(LONG.text.length);

    await run.deliver();
    expect(store().phase).toBe('speaking');
    await run.end();
    expect(run.module.synthesize).toHaveBeenCalledTimes(2);

    const rest = run.module.synthesize.mock.calls[1][0];
    expect(`${opener} ${rest}`).toBe(LONG.text);

    await run.deliver();
    expect(player.enqueue).toHaveBeenCalledTimes(2);
    await run.end();
    player.finishPlayback();
    await reading;
    expect(run.module.dispose).toHaveBeenCalledTimes(1);
  });

  it('does not start the remainder when stopped between the two calls', async () => {
    const { run, reading } = startLong();
    await run.deliver();

    const stopping = store().stop();
    await run.end();
    await Promise.all([stopping, reading]);

    expect(run.module.synthesize).toHaveBeenCalledTimes(1);
    expect(run.module.dispose).toHaveBeenCalledTimes(1);
  });

  it('hands one call for a short text', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const reading = store().toggle(7, PLAN);
    await run.deliver();
    await run.end();
    expect(run.module.synthesize).toHaveBeenCalledTimes(1);
    const stopping = store().stop();
    await Promise.all([stopping, reading]);
  });
});

describe('waiting for the next chunk', () => {
  const MULTI: ChunkMeta = { chunkIndex: 0, totalChunks: 3, duration: 10 };

  const listenersOf = () =>
    mockPlayer.mock.calls[0][1] as {
      onStarved: () => void;
      onFed: () => void;
    };

  const startMulti = async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await run.deliver(undefined, MULTI);
    return { run, player, reading };
  };

  const finishUp = async (run: FakeRun, reading: Promise<void>) => {
    const stopping = store().stop();
    await run.deliver();
    await Promise.all([stopping, reading]);
  };

  it('starts buffering when the queue runs dry mid-synthesis and leaves it with the next chunk', async () => {
    const { run, reading } = await startMulti();
    expect(store().phase).toBe('speaking');

    listenersOf().onStarved();
    expect(store().phase).toBe('buffering');

    await run.deliver(undefined, { ...MULTI, chunkIndex: 1 });
    listenersOf().onFed();
    expect(store().phase).toBe('speaking');

    await finishUp(run, reading);
  });

  it('does not buffer when the queue empties after the last chunk', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const reading = store().toggle(7, PLAN);
    await run.deliver(undefined, { ...MULTI, chunkIndex: 2 });

    listenersOf().onStarved();

    expect(store().phase).toBe('speaking');
    await finishUp(run, reading);
  });

  it('does not buffer while paused and buffers on resume when still dry', async () => {
    const { run, player, reading } = await startMulti();
    await store().pause();

    listenersOf().onStarved();
    expect(store().phase).toBe('paused');

    await store().resume();
    expect(store().phase).toBe('buffering');
    expect(player.resume).toHaveBeenCalledTimes(1);

    await finishUp(run, reading);
  });

  it('resumes into speaking when a chunk arrived during the pause', async () => {
    const { run, reading } = await startMulti();
    await store().pause();
    listenersOf().onStarved();
    listenersOf().onFed();

    await store().resume();

    expect(store().phase).toBe('speaking');
    await finishUp(run, reading);
  });

  it('does not offer pause while buffering', async () => {
    const { run, player, reading } = await startMulti();
    listenersOf().onStarved();

    await store().pause();

    expect(store().phase).toBe('buffering');
    expect(player.pause).not.toHaveBeenCalled();
    await finishUp(run, reading);
  });

  it('stops while buffering', async () => {
    const { run, player, reading } = await startMulti();
    listenersOf().onStarved();

    const stopping = store().stop();

    expect(store().phase).toBe('idle');
    expect(player.stop).toHaveBeenCalled();
    await run.deliver();
    await Promise.all([stopping, reading]);
  });
});

describe('delivery mode', () => {
  const CONFIG = 'ios:balanced';
  const FOUR: ChunkMeta = { chunkIndex: 0, totalChunks: 4, duration: 10 };
  let clock = 0;
  let nowSpy: jest.SpyInstance;

  const chunkAt = (index: number, total = 4): ChunkMeta => ({
    chunkIndex: index,
    totalChunks: total,
    duration: 10,
  });

  const deliverTaking = async (
    run: FakeRun,
    seconds: number,
    meta: ChunkMeta,
    audio = new Float32Array([0.1, 0.2])
  ) => {
    await flush();
    clock += seconds * 1000;
    await run.deliver(audio, meta);
  };

  const start = () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    return { run, player, reading };
  };

  const complete = async (
    run: FakeRun,
    player: ReturnType<typeof fakePlayer>,
    reading: Promise<void>
  ) => {
    await run.end();
    player.finishPlayback();
    await reading;
  };

  beforeEach(() => {
    clock = 0;
    nowSpy = jest.spyOn(performance, 'now').mockImplementation(() => clock);
  });

  afterEach(() => {
    nowSpy.mockImplementation(() => Date.now());
  });

  it('streams from the first chunk when the stored factor is within the threshold', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { [CONFIG]: 0.8 } });
    const { run, player, reading } = start();
    await deliverTaking(run, 1, FOUR);
    expect(store().phase).toBe('speaking');
    expect(player.enqueue).toHaveBeenCalledTimes(1);
    await complete(run, player, reading);
  });

  it('without an estimate, waits for everything once the stored factor leaves no margin', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { [CONFIG]: 0.88 } });
    const { run, player, reading } = start();
    await deliverTaking(run, 1, chunkAt(0));
    expect(store().phase).toBe('synthesizing');
    await deliverTaking(run, 1, chunkAt(1));
    expect(mockPlayer).not.toHaveBeenCalled();
    expect(store().phase).toBe('synthesizing');
    await deliverTaking(run, 1, chunkAt(2));
    await deliverTaking(run, 1, chunkAt(3));
    await run.end();
    expect(store().phase).toBe('speaking');
    expect(player.enqueue).toHaveBeenCalledTimes(4);
    player.finishPlayback();
    await reading;
  });

  it('plays the prepared chunks in the order they were produced', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { [CONFIG]: 2 } });
    const { run, player, reading } = start();
    for (const index of [0, 1, 2]) {
      await deliverTaking(run, 1, chunkAt(index, 3), new Float32Array([index]));
    }
    await complete(run, player, reading);
    expect(player.enqueue.mock.calls.map(([audio]) => audio[0])).toEqual([
      0, 1, 2,
    ]);
  });

  it('does not play the opener before measuring it, then streams when it was quick', async () => {
    const { run, player, reading } = start();
    await flush();
    expect(mockPlayer).not.toHaveBeenCalled();
    await deliverTaking(run, 2, chunkAt(0, 2));
    expect(player.enqueue).toHaveBeenCalledTimes(1);
    expect(store().phase).toBe('speaking');
    await deliverTaking(run, 2, chunkAt(1, 2));
    await complete(run, player, reading);
  });

  it('keeps the opener back and prepares everything when the opener was slow', async () => {
    const { run, player, reading } = start();
    await deliverTaking(run, 20, chunkAt(0, 2));
    expect(mockPlayer).not.toHaveBeenCalled();
    expect(store().phase).toBe('synthesizing');
    await deliverTaking(run, 20, chunkAt(1, 2));
    await run.end();
    expect(player.enqueue).toHaveBeenCalledTimes(2);
    player.finishPlayback();
    await reading;
  });

  it('reports progress that never goes back and reaches 1 only at the end', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { [CONFIG]: 2 } });
    const { run, player, reading } = start();
    const seen: number[] = [];
    for (const index of [0, 1, 2, 3]) {
      await deliverTaking(run, 1, chunkAt(index));
      seen.push(store().synthesisProgress);
    }
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(seen.slice(0, 3).every((value) => value < 1)).toBe(true);
    expect(seen[3]).toBe(1);
    await complete(run, player, reading);
  });

  it('without an estimate, moves the progress with the chunks while it waits for everything', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { [CONFIG]: 2 } });
    const { run, player, reading } = start();
    await deliverTaking(run, 1, chunkAt(0));
    expect(store().phase).toBe('synthesizing');
    expect(store().synthesisProgress).toBeCloseTo(0.25, 5);
    await deliverTaking(run, 1, chunkAt(1));
    expect(store().synthesisProgress).toBeCloseTo(0.5, 5);
    await deliverTaking(run, 1, chunkAt(2));
    await deliverTaking(run, 1, chunkAt(3));
    await complete(run, player, reading);
  });

  it('keeps streaming while a good phone reads just above the threshold', async () => {
    useSettingsStore.getState().recordReadAloudSpeed(CONFIG, 0.78);
    useSettingsStore.getState().recordReadAloudSpeed(CONFIG, 0.92);
    expect(
      useSettingsStore.getState().readAloudSpeedByConfig[CONFIG]
    ).toBeCloseTo(0.85, 10);
    const { run, player, reading } = start();
    await deliverTaking(run, 1, chunkAt(0));
    expect(player.enqueue).toHaveBeenCalledTimes(1);
    await complete(run, player, reading);
  });

  it('without an estimate, keeps waiting while a slow phone reads just below the margin', async () => {
    useSettingsStore.getState().recordReadAloudSpeed(CONFIG, 0.95);
    useSettingsStore.getState().recordReadAloudSpeed(CONFIG, 0.85);
    const { run, player, reading } = start();
    await deliverTaking(run, 1, chunkAt(0));
    expect(player.enqueue).not.toHaveBeenCalled();
    await complete(run, player, reading);
  });

  it('stores the median factor of the chunks, ignoring the first one', async () => {
    const { run, player, reading } = start();
    await deliverTaking(run, 90, chunkAt(0));
    await deliverTaking(run, 2, chunkAt(1));
    await deliverTaking(run, 4, chunkAt(2));
    await deliverTaking(run, 3, chunkAt(3));
    await complete(run, player, reading);
    expect(
      useSettingsStore.getState().readAloudSpeedByConfig[CONFIG]
    ).toBeCloseTo(0.3, 5);
  });

  it('keeps reading but records no speed when the chat model wrote a digest meanwhile', async () => {
    const { run, player, reading } = start();
    await deliverTaking(run, 2, chunkAt(0));
    useLLMStore.setState({ isUtilityGenerating: true });
    await deliverTaking(run, 9, chunkAt(1));
    useLLMStore.setState({ isUtilityGenerating: false });
    await deliverTaking(run, 2, chunkAt(2));
    await deliverTaking(run, 2, chunkAt(3));
    expect(store().phase).not.toBe('idle');
    await complete(run, player, reading);
    expect(player.enqueue).toHaveBeenCalledTimes(4);
    expect(
      useSettingsStore.getState().readAloudSpeedByConfig[CONFIG]
    ).toBeUndefined();
  });

  it('records no speed when a digest was still being written as the reading started', async () => {
    useLLMStore.setState({ isUtilityGenerating: true });
    const { run, player, reading } = start();
    await deliverTaking(run, 2, chunkAt(0));
    useLLMStore.setState({ isUtilityGenerating: false });
    await deliverTaking(run, 2, chunkAt(1));
    await deliverTaking(run, 2, chunkAt(2));
    await deliverTaking(run, 2, chunkAt(3));
    await complete(run, player, reading);
    expect(
      useSettingsStore.getState().readAloudSpeedByConfig[CONFIG]
    ).toBeUndefined();
  });

  it('does not store a factor from a reading of one chunk', async () => {
    const { run, player, reading } = start();
    await deliverTaking(run, 5, chunkAt(0, 1));
    await complete(run, player, reading);
    expect(
      useSettingsStore.getState().readAloudSpeedByConfig[CONFIG]
    ).toBeUndefined();
  });

  it('stores the factor of the second chunk when a reading has two', async () => {
    const { run, player, reading } = start();
    await deliverTaking(run, 9, chunkAt(0, 2));
    await deliverTaking(run, 5, chunkAt(1, 2));
    await complete(run, player, reading);
    expect(
      useSettingsStore.getState().readAloudSpeedByConfig[CONFIG]
    ).toBeCloseTo(0.5, 5);
  });

  it('records nothing when the clock ran backwards', async () => {
    const { run, player, reading } = start();
    await deliverTaking(run, 3, chunkAt(0, 3));
    await deliverTaking(run, -5, chunkAt(1, 3));
    await deliverTaking(run, 8, chunkAt(2, 3));
    await complete(run, player, reading);
    const stored = useSettingsStore.getState().readAloudSpeedByConfig[CONFIG];
    expect(stored).toBeCloseTo(0.8, 5);
  });

  it('tells a slow phone once that answers are prepared first', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { [CONFIG]: 1 } });
    for (let round = 0; round < 2; round++) {
      const { run, player, reading } = start();
      await deliverTaking(run, 12, chunkAt(0, 2));
      await deliverTaking(run, 12, chunkAt(1, 2));
      await complete(run, player, reading);
    }
    const slowNotices = (Toast.show as jest.Mock).mock.calls.filter(
      ([arg]) => arg.text1 === READ_ALOUD_SLOW_NOTICE_MESSAGE
    );
    expect(slowNotices).toHaveLength(1);
    expect(useSettingsStore.getState().readAloudSlowNoticeShown).toBe(true);
  });

  const turnedOffNotices = () =>
    (Toast.show as jest.Mock).mock.calls.filter(([arg]) =>
      arg.text1.includes('turned off')
    );

  const readTooSlow = async () => {
    const { run, player, reading } = start();
    await deliverTaking(run, 30, chunkAt(0, 2));
    await deliverTaking(run, 30, chunkAt(1, 2));
    await complete(run, player, reading);
  };

  it('tells a too slow phone once that reading aloud was turned off', async () => {
    await readTooSlow();
    await readTooSlow();
    expect(turnedOffNotices()).toHaveLength(1);
  });

  it('does not say it was turned off when the user forced it on', async () => {
    useSettingsStore.setState({ readAloudUseAnyway: true });
    await readTooSlow();
    expect(turnedOffNotices()).toHaveLength(0);
    expect(useSettingsStore.getState().readAloudTooSlowNoticeShown).toBe(false);
  });

  describe('with an estimate of every chunk', () => {
    const LONG_PLAN: ReadAloudPlan = {
      ...PLAN,
      text: 'The first sentence is short and clear. The second one is a bit longer than that. A third sentence follows after that, with a few more words to say.',
    };
    const OPENER: ChunkMeta = { chunkIndex: 0, totalChunks: 1, duration: 5 };
    const REST_SECONDS = [15, 15, 5];
    const restChunk = (index: number, duration?: number): ChunkMeta => ({
      chunkIndex: index,
      totalChunks: 3,
      duration: duration ?? REST_SECONDS[index]!,
    });

    const startWithEstimate = (stored: number | undefined) => {
      (tryEstimateChunkSeconds as jest.Mock).mockReturnValue([
        [5],
        [15, 15, 5],
      ]);
      (loadVoiceReference as jest.Mock).mockResolvedValue({
        transcript: 'Hello.',
        frames: 10,
        speechFrames: 10,
      });
      useSettingsStore.setState({
        readAloudSpeedByConfig:
          stored === undefined ? {} : { [CONFIG]: stored },
      });
      const run = fakeRun();
      const player = fakePlayer();
      mockCreate.mockResolvedValue(run.module);
      mockPlayer.mockReset();
      mockPlayer.mockReturnValue(player);
      const reading = store().toggle(7, LONG_PLAN);
      return { run, player, reading };
    };

    const arrive = async (
      run: FakeRun,
      factor: number,
      meta: ChunkMeta,
      then: () => void = () => {}
    ) => {
      await flush();
      clock += factor * meta.duration * 1000;
      await run.deliver(new Float32Array([0.1]), meta);
      then();
    };

    const finish = async (
      run: FakeRun,
      player: ReturnType<typeof fakePlayer>,
      reading: Promise<void>
    ) => {
      await run.end();
      await run.end();
      player.finishPlayback();
      await reading;
    };

    it('starts right after the opener on a fast phone', async () => {
      const { run, player, reading } = startWithEstimate(0.25);
      await arrive(run, 0.25, OPENER);
      expect(store().phase).toBe('speaking');
      expect(player.enqueue).toHaveBeenCalledTimes(1);
      await run.end();
      for (const index of [0, 1, 2]) {
        await arrive(run, 0.25, restChunk(index));
        expect(player.enqueue).toHaveBeenCalledTimes(2 + index);
      }
      await finish(run, player, reading);
    });

    it('starts after the second chunk on a phone at 0.9, and not before', async () => {
      const { run, player, reading } = startWithEstimate(0.9);
      await arrive(run, 0.9, OPENER);
      expect(store().phase).toBe('synthesizing');
      expect(player.enqueue).not.toHaveBeenCalled();
      await run.end();
      await arrive(run, 0.9, restChunk(0));
      expect(store().phase).toBe('speaking');
      expect(player.enqueue).toHaveBeenCalledTimes(2);
      await arrive(run, 0.9, restChunk(1));
      expect(player.enqueue).toHaveBeenCalledTimes(3);
      await arrive(run, 0.9, restChunk(2));
      expect(player.enqueue).toHaveBeenCalledTimes(4);
      await finish(run, player, reading);
    });

    it('waits until three chunks are in on a phone at 2', async () => {
      const { run, player, reading } = startWithEstimate(2);
      await arrive(run, 2, OPENER);
      await run.end();
      await arrive(run, 2, restChunk(0));
      expect(player.enqueue).not.toHaveBeenCalled();
      await arrive(run, 2, restChunk(1));
      expect(player.enqueue).toHaveBeenCalledTimes(3);
      await arrive(run, 2, restChunk(2));
      await finish(run, player, reading);
    });

    it('always starts once the last chunk has arrived', async () => {
      const { run, player, reading } = startWithEstimate(10);
      await arrive(run, 10, OPENER);
      await run.end();
      await arrive(run, 10, restChunk(0));
      await arrive(run, 10, restChunk(1));
      expect(player.enqueue).not.toHaveBeenCalled();
      await arrive(run, 10, restChunk(2));
      expect(store().phase).toBe('speaking');
      expect(player.enqueue).toHaveBeenCalledTimes(4);
      await finish(run, player, reading);
    });

    it('reports progress toward the start, forward only, and 1 when playing', async () => {
      const { run, player, reading } = startWithEstimate(2);
      const seen: number[] = [];
      await arrive(run, 2, OPENER, () => seen.push(store().synthesisProgress));
      await run.end();
      await arrive(run, 2, restChunk(0), () =>
        seen.push(store().synthesisProgress)
      );
      expect(seen[0]).toBeCloseTo(5 / 35, 5);
      expect(seen[1]).toBeCloseTo(20 / 35, 5);
      await arrive(run, 2, restChunk(1));
      expect(store().synthesisProgress).toBe(1);
      expect(store().phase).toBe('speaking');
      await arrive(run, 2, restChunk(2));
      await finish(run, player, reading);
    });

    it('goes to buffering when the audio runs dry after the start', async () => {
      const { run, player, reading } = startWithEstimate(0.25);
      await arrive(run, 0.25, OPENER);
      await run.end();
      const listeners = mockPlayer.mock.calls[0][1] as {
        onStarved: () => void;
        onFed: () => void;
      };
      listeners.onStarved();
      expect(store().phase).toBe('buffering');
      await arrive(run, 0.25, restChunk(0));
      listeners.onFed();
      expect(store().phase).toBe('speaking');
      await arrive(run, 0.25, restChunk(1));
      await arrive(run, 0.25, restChunk(2));
      await finish(run, player, reading);
    });

    it('starts earlier when the first chunk of the rest is longer than estimated', async () => {
      const { run, player, reading } = startWithEstimate(0.9);
      await arrive(run, 0.9, OPENER);
      await run.end();
      await arrive(run, 0.9, restChunk(0, 25));
      expect(player.enqueue).toHaveBeenCalledTimes(2);
      await arrive(run, 0.9, restChunk(1));
      await arrive(run, 0.9, restChunk(2));
      await finish(run, player, reading);
    });

    it('keeps waiting when the first chunk of the rest is shorter than estimated', async () => {
      const { run, player, reading } = startWithEstimate(0.9);
      await arrive(run, 0.9, OPENER);
      await run.end();
      await arrive(run, 0.9, restChunk(0, 4));
      expect(player.enqueue).not.toHaveBeenCalled();
      await arrive(run, 0.9, restChunk(1));
      expect(player.enqueue).toHaveBeenCalledTimes(3);
      await arrive(run, 0.9, restChunk(2));
      await finish(run, player, reading);
    });

    it('uses the opener itself when nothing is stored, and waits for a cold opener', async () => {
      const { run, player, reading } = startWithEstimate(undefined);
      await arrive(run, 1.5, OPENER);
      expect(player.enqueue).not.toHaveBeenCalled();
      await run.end();
      await arrive(run, 0.3, restChunk(0));
      expect(player.enqueue).toHaveBeenCalledTimes(2);
      await arrive(run, 0.3, restChunk(1));
      await arrive(run, 0.3, restChunk(2));
      await finish(run, player, reading);
    });
  });
});

describe('replaying a finished reading', () => {
  const AUDIO = new Float32Array([0.1, 0.2, 0.3]);

  const readOnce = async (plan: ReadAloudPlan = PLAN, messageId = 7) => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(messageId, plan);
    await run.deliver(AUDIO, SINGLE_CHUNK);
    await run.end();
    player.finishPlayback();
    await reading;
    return { run, player };
  };

  const startReplay = async (action: () => Promise<void>) => {
    const player = fakePlayer();
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(player);
    const replaying = action();
    await flush();
    await flush();
    return { player, replaying };
  };

  it('stays finished after the reading ends', async () => {
    await readOnce();
    expect(store().phase).toBe('finished');
    expect(store().messageId).toBe(7);
  });

  it('replays the same audio through a fresh player without loading the model', async () => {
    await readOnce();
    mockCreate.mockClear();
    const { player, replaying } = await startReplay(() => store().replay());
    expect(mockCreate).not.toHaveBeenCalled();
    expect(localReadAloudModel).toHaveBeenCalledTimes(1);
    expect(store().phase).toBe('speaking');
    expect(player.enqueue).toHaveBeenCalledWith(AUDIO);
    player.finishPlayback();
    await replaying;
    expect(store().phase).toBe('finished');
  });

  it('replays from the speaker under the same message too', async () => {
    await readOnce();
    mockCreate.mockClear();
    const { player, replaying } = await startReplay(() =>
      store().toggle(7, PLAN)
    );
    expect(mockCreate).not.toHaveBeenCalled();
    expect(player.enqueue).toHaveBeenCalledWith(AUDIO);
    player.finishPlayback();
    await replaying;
  });

  it('hides the control on dismiss yet replays from the speaker without the model', async () => {
    await readOnce();
    await store().dismiss();
    expect(store().phase).toBe('idle');
    mockCreate.mockClear();
    const { player, replaying } = await startReplay(() =>
      store().toggle(7, PLAN)
    );
    expect(mockCreate).not.toHaveBeenCalled();
    expect(player.enqueue).toHaveBeenCalledWith(AUDIO);
    player.finishPlayback();
    await replaying;
  });

  it('keeps the recording when dismissed in the middle of a replay', async () => {
    await readOnce();
    const first = await startReplay(() => store().replay());
    await store().dismiss();
    await first.replaying;
    expect(store().phase).toBe('idle');
    mockCreate.mockClear();
    const { player, replaying } = await startReplay(() =>
      store().toggle(7, PLAN)
    );
    expect(mockCreate).not.toHaveBeenCalled();
    expect(player.enqueue).toHaveBeenCalledWith(AUDIO);
    player.finishPlayback();
    await replaying;
  });

  it.each([
    ['speed', () => useSettingsStore.setState({ readAloudSpeed: 1.5 })],
    ['quality', () => useSettingsStore.setState({ readAloudQuality: 'best' })],
  ])('does not replay after the %s changed', async (_name, change) => {
    await readOnce();
    change();
    mockCreate.mockClear();
    await store().replay();
    expect(store().phase).toBe('idle');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('synthesizes anew from the speaker when the voice changed', async () => {
    await readOnce();
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const reading = store().toggle(7, { ...PLAN, voice: 'en_male_angry' });
    await run.deliver();
    expect(mockCreate).toHaveBeenCalled();
    const stopping = store().stop();
    await run.deliver();
    await Promise.all([stopping, reading]);
  });

  it('is cleared by the close button', async () => {
    await readOnce();
    await store().stop();
    expect(store().phase).toBe('idle');
    mockCreate.mockClear();
    await store().replay();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(store().phase).toBe('idle');
  });

  it('is cleared by reading another message', async () => {
    await readOnce();
    await readOnce(PLAN, 8);
    const run = fakeRun();
    mockCreate.mockClear();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const reading = store().toggle(7, PLAN);
    await run.deliver();
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const stopping = store().stop();
    await run.deliver();
    await Promise.all([stopping, reading]);
  });

  it('is not kept for a voice preview', async () => {
    await readOnce({ ...PLAN }, READ_ALOUD_PREVIEW_SLOT);
    expect(store().phase).toBe('idle');
  });

  it('is kept, yet shown as stopped rather than finished, when the app goes to the background during a replay', async () => {
    await readOnce();
    const { player, replaying } = await startReplay(() => store().replay());
    appStateHandler?.('background');
    player.finishPlayback();
    await replaying;
    expect(store().phase).toBe('idle');
    mockCreate.mockClear();
    const again = await startReplay(() => store().toggle(7, PLAN));
    expect(mockCreate).not.toHaveBeenCalled();
    expect(again.player.enqueue).toHaveBeenCalledWith(AUDIO);
    again.player.finishPlayback();
    await again.replaying;
  });

  it('is kept, yet shown as stopped rather than finished, when the app goes to the background after the speech was produced', async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await run.deliver(AUDIO, SINGLE_CHUNK);
    await run.end();
    appStateHandler?.('background');
    await reading;
    expect(store().phase).toBe('idle');
    expect(store().messageId).toBeNull();
    mockCreate.mockClear();
    const again = await startReplay(() => store().toggle(7, PLAN));
    expect(mockCreate).not.toHaveBeenCalled();
    expect(again.player.enqueue).toHaveBeenCalledWith(AUDIO);
    again.player.finishPlayback();
    await again.replaying;
  });

  it('is not kept when stopped while it was still being made', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(fakePlayer());
    const reading = store().toggle(7, PLAN);
    await run.deliver(AUDIO, { chunkIndex: 0, totalChunks: 3, duration: 1 });
    const stopping = store().stop();
    await run.deliver();
    await Promise.all([stopping, reading]);
    expect(store().phase).toBe('idle');
    await store().replay();
    expect(store().phase).toBe('idle');
  });

  it('is blocked while the chat model is generating', async () => {
    await readOnce();
    useLLMStore.setState({ isGenerating: true });
    mockCreate.mockClear();
    await store().replay();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: READ_ALOUD_BUSY_MESSAGE })
    );
    expect(store().phase).toBe('finished');
  });

  it('reports how far the playback is', async () => {
    await readOnce();
    const { player, replaying } = await startReplay(() => store().replay());
    player.elapsedSeconds = jest.fn(() => 0.5);
    expect(store().getPlaybackFraction()).toBeCloseTo(0.5, 5);
    player.finishPlayback();
    await replaying;
  });
});

describe('the playback total', () => {
  const REFERENCE = {
    transcript:
      'This is the reference clip transcript of the voice which says some words aloud.',
    frames: 150,
    speechFrames: 120,
  };
  const LONG_REFERENCE = { transcript: 'Hi.', frames: 500, speechFrames: 500 };
  const CONFIG = 'ios:balanced';
  const THREE_CHUNKS = (index: number, duration: number): ChunkMeta => ({
    chunkIndex: index,
    totalChunks: 3,
    duration,
  });

  const start = (factor: number | undefined, reference = REFERENCE) => {
    (loadVoiceReference as jest.Mock).mockResolvedValue(reference);
    useSettingsStore.setState({
      readAloudSpeedByConfig: factor === undefined ? {} : { [CONFIG]: factor },
    });
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    return { run, player, reading };
  };

  const playedTo = (player: ReturnType<typeof fakePlayer>, seconds: number) => {
    player.elapsedSeconds = jest.fn(() => seconds);
    return store().getPlaybackFraction();
  };

  const streamThrough = async (durations: number[], reference = REFERENCE) => {
    const { run, player, reading } = start(0.3, reference);
    await flush();
    await flush();
    const estimate = store().totalSeconds;
    const fractions: number[] = [];
    let produced = 0;
    for (const [index, duration] of durations.entries()) {
      await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(index, duration));
      produced += duration;
      fractions.push(playedTo(player, produced * 0.5));
    }
    await run.end();
    fractions.push(playedTo(player, produced * 0.9));
    fractions.push(playedTo(player, produced));
    player.finishPlayback();
    await reading;
    return { estimate, fractions, produced };
  };

  it('is set from the voice before any audio exists and stays until the chunks are all in', async () => {
    const { run, player, reading } = start(0.3);
    await flush();
    await flush();
    const estimate = store().totalSeconds;
    expect(estimate).toBeCloseTo(1.615, 3);
    expect(player.enqueue).not.toHaveBeenCalled();

    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(0, 5));
    expect(store().totalSeconds).toBe(estimate);
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(1, 5));
    expect(store().totalSeconds).toBe(estimate);
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(2, 5));
    await run.end();
    expect(store().totalSeconds).toBe(15);
    player.finishPlayback();
    await reading;
  });

  it('still plays the reading when the estimate cannot be made, and shows no error', async () => {
    const unreadable = {
      frames: 150,
      speechFrames: 120,
      get transcript(): string {
        throw new TypeError('transcript is unreadable');
      },
    };
    const { run, player, reading } = start(0.3, unreadable);
    await flush();
    await flush();
    expect(store().totalSeconds).toBeNull();
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(0, 5));
    expect(player.enqueue).toHaveBeenCalledTimes(1);
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(1, 5));
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(2, 5));
    await run.end();
    player.finishPlayback();
    await reading;
    expect(Toast.show).not.toHaveBeenCalled();
  });

  it('only moves forward and ends at one when the estimate was too short', async () => {
    const { estimate, fractions, produced } = await streamThrough([5, 5, 5]);
    expect(estimate).toBeLessThan(produced);
    fractions.forEach((fraction, index) => {
      if (index > 0) {
        expect(fraction).toBeGreaterThanOrEqual(fractions[index - 1]!);
      }
      expect(fraction).toBeLessThanOrEqual(1);
    });
    expect(fractions[fractions.length - 1]).toBe(1);
  });

  it('only moves forward and ends at one when the estimate was too long', async () => {
    const { estimate, fractions, produced } = await streamThrough(
      [0.4, 0.4, 0.4],
      LONG_REFERENCE
    );
    expect(estimate).toBeGreaterThan(produced);
    fractions.forEach((fraction, index) => {
      if (index > 0) {
        expect(fraction).toBeGreaterThanOrEqual(fractions[index - 1]!);
      }
    });
    expect(fractions[fractions.length - 1]).toBe(1);
  });

  it('never reaches the end before the last chunk exists', async () => {
    const { run, player, reading } = start(0.3);
    await flush();
    await flush();
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(0, 5));
    expect(playedTo(player, 100)).toBeLessThan(1);
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(1, 5));
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(2, 5));
    await run.end();
    player.finishPlayback();
    await reading;
  });

  it('uses the real total from the start when the audio is prepared first', async () => {
    const { run, player, reading } = start(2);
    await flush();
    await flush();
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(0, 4));
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(1, 4));
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(2, 4));
    await run.end();
    expect(store().totalSeconds).toBe(12);
    expect(player.enqueue).toHaveBeenCalledTimes(3);
    expect(playedTo(player, 3)).toBeCloseTo(0.25, 5);
    expect(playedTo(player, 12)).toBe(1);
    player.finishPlayback();
    await reading;
  });

  it('knows no total without a voice reference and still never moves back', async () => {
    (loadVoiceReference as jest.Mock).mockResolvedValue(null);
    useSettingsStore.setState({ readAloudSpeedByConfig: { [CONFIG]: 0.3 } });
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await flush();
    await flush();
    expect(store().totalSeconds).toBeNull();
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(0, 2));
    const first = playedTo(player, 1);
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(1, 20));
    expect(playedTo(player, 1.1)).toBeGreaterThanOrEqual(first);
    await run.deliver(new Float32Array([0.1]), THREE_CHUNKS(2, 20));
    await run.end();
    player.finishPlayback();
    await reading;
  });

  it('is the cached real total when listening again', async () => {
    (loadVoiceReference as jest.Mock).mockResolvedValue(REFERENCE);
    useSettingsStore.setState({ readAloudSpeedByConfig: { [CONFIG]: 0.3 } });
    const run = fakeRun();
    const first = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(first);
    const reading = store().toggle(7, PLAN);
    await run.deliver(new Float32Array([0.1]), {
      ...SINGLE_CHUNK,
      duration: 6,
    });
    await run.end();
    first.finishPlayback();
    await reading;
    expect(store().phase).toBe('finished');
    expect(store().totalSeconds).toBe(6);

    const second = fakePlayer();
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(second);
    const replaying = store().replay();
    await flush();
    await flush();
    expect(store().totalSeconds).toBe(6);
    expect(playedTo(second, 3)).toBeCloseTo(0.5, 5);
    second.finishPlayback();
    await replaying;
  });
});

describe('a queued reading that must not start', () => {
  const queueSecondBehindFirst = async () => {
    const first = fakeRun();
    mockCreate.mockResolvedValueOnce(first.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const reading = store().toggle(7, PLAN);
    await first.deliver();
    const second = store().toggle(8, PLAN);
    await flush();
    return { first, reading, second };
  };

  const settleFirst = async ({
    first,
    reading,
    second,
  }: Awaited<ReturnType<typeof queueSecondBehindFirst>>) => {
    await first.deliver();
    await Promise.all([reading, second]);
  };

  afterEach(() => {
    useSTTStore.getState().setDictating(false);
  });

  it('does not start when dictation began while it waited', async () => {
    const queued = await queueSecondBehindFirst();
    useSTTStore.getState().setDictating(true);
    await settleFirst(queued);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(store().phase).toBe('idle');
  });

  it('does not start when the audio session now belongs to someone else', async () => {
    const queued = await queueSecondBehindFirst();
    useSTTStore.getState().claimAudioSession();
    await settleFirst(queued);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(store().phase).toBe('idle');
  });

  it('does not start when the chat model began generating while it waited', async () => {
    const queued = await queueSecondBehindFirst();
    useLLMStore.setState({ isGenerating: true });
    await settleFirst(queued);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(store().phase).toBe('idle');
  });

  it('starts when nothing changed while it waited', async () => {
    const queued = await queueSecondBehindFirst();
    const second = fakeRun();
    mockCreate.mockResolvedValueOnce(second.module);
    await queued.first.deliver();
    await queued.reading;
    await second.deliver();
    expect(mockCreate).toHaveBeenCalledTimes(2);
    const stopping = store().stop();
    await second.deliver();
    await Promise.all([stopping, queued.second]);
  });
});

describe('audio interruptions', () => {
  const handlerFor = (name: string) => {
    const call = (AudioManager.addSystemEventListener as jest.Mock).mock.calls
      .filter(([event]) => event === name)
      .pop();
    return call?.[1] as (event: unknown) => void;
  };

  const readThrough = async (finishLast: boolean) => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await flush();
    await flush();
    await run.deliver(new Float32Array([0.1]), {
      chunkIndex: 0,
      totalChunks: finishLast ? 1 : 2,
      duration: 1,
    });
    if (finishLast) await run.end();
    return { run, player, reading };
  };

  it('stops when a call begins, shows the reading as stopped and keeps its audio', async () => {
    const { player, reading } = await readThrough(true);
    handlerFor('interruption')({ type: 'began', shouldResume: false });
    expect(store().phase).toBe('idle');
    await reading;
    expect(player.stop).toHaveBeenCalled();
    mockCreate.mockClear();
    const again = fakePlayer();
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(again);
    const replaying = store().toggle(7, PLAN);
    await flush();
    await flush();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(again.enqueue).toHaveBeenCalled();
    again.finishPlayback();
    await replaying;
  });

  it('drops a reading that is not complete yet', async () => {
    const { run, reading } = await readThrough(false);
    handlerFor('interruption')({ type: 'began', shouldResume: false });
    expect(store().phase).toBe('idle');
    await run.deliver();
    await reading;
  });

  it('ignores the end of an interruption', async () => {
    const { player, reading } = await readThrough(true);
    handlerFor('interruption')({ type: 'ended', shouldResume: true });
    expect(store().phase).toBe('speaking');
    player.finishPlayback();
    await reading;
  });

  it('stops when the output device goes away', async () => {
    const { run, reading } = await readThrough(false);
    handlerFor('routeChange')({ reason: 'NewDeviceAvailable' });
    expect(store().phase).toBe('speaking');
    handlerFor('routeChange')({ reason: 'OldDeviceUnavailable' });
    expect(store().phase).toBe('idle');
    await run.deliver();
    await reading;
  });

  it('stops listening to the system when the reading ends', async () => {
    const { player, reading } = await readThrough(true);
    const subscriptions = (
      AudioManager.addSystemEventListener as jest.Mock
    ).mock.results.map((result) => result.value);
    player.finishPlayback();
    await reading;
    expect(subscriptions).toHaveLength(2);
    subscriptions.forEach((subscription) =>
      expect(subscription.remove).toHaveBeenCalled()
    );
  });
});

describe('winding down a reading', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not let a hung audio context block the next reading for ever', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    const hung = { ...fakePlayer(), finish: jest.fn(async () => {}) };
    hung.stop = jest.fn(() => new Promise<void>(() => {}));
    const first = fakeRun();
    mockCreate.mockResolvedValueOnce(first.module);
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(hung);
    const reading = store().toggle(7, PLAN);
    await first.deliver(new Float32Array([0.1]), SINGLE_CHUNK);
    await first.end();

    const second = fakeRun();
    mockCreate.mockResolvedValueOnce(second.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const next = store().toggle(8, PLAN);
    await flush();
    expect(mockCreate).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(READ_ALOUD_WIND_DOWN_TIMEOUT_MS);
    await flush();
    await flush();
    expect(mockCreate).toHaveBeenCalledTimes(2);

    jest.useRealTimers();
    const stopping = store().stop();
    await second.deliver();
    await Promise.all([stopping, reading, next]);
  });
});

describe('taking the audio session', () => {
  const activations = () =>
    (AudioManager.setAudioSessionActivity as jest.Mock).mock.calls.filter(
      ([active]) => active === true
    );
  const deactivations = () =>
    (AudioManager.setAudioSessionActivity as jest.Mock).mock.calls.filter(
      ([active]) => active === false
    );
  const activationOrder = () =>
    (AudioManager.setAudioSessionActivity as jest.Mock).mock
      .invocationCallOrder[0]!;

  it('waits for the first audio instead of taking it when the reading starts', async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await flush();
    await flush();
    expect(activations()).toHaveLength(0);
    expect(AudioManager.setAudioSessionOptions).not.toHaveBeenCalled();

    await run.deliver(new Float32Array([0.1]), {
      chunkIndex: 0,
      totalChunks: 2,
      duration: 1,
    });
    expect(activations()).toHaveLength(1);
    expect(AudioManager.setAudioSessionOptions).toHaveBeenCalledTimes(1);
    expect(activationOrder()).toBeLessThan(
      player.enqueue.mock.invocationCallOrder[0]!
    );

    await run.deliver(new Float32Array([0.1]), {
      chunkIndex: 1,
      totalChunks: 2,
      duration: 1,
    });
    expect(activations()).toHaveLength(1);
    await run.end();
    player.finishPlayback();
    await reading;
    expect(deactivations()).toHaveLength(1);
  });

  it('keeps the session free while the audio is being prepared first', async () => {
    useSettingsStore.setState({
      readAloudSpeedByConfig: { 'ios:balanced': 2 },
    });
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await run.deliver(new Float32Array([0.1]), {
      chunkIndex: 0,
      totalChunks: 2,
      duration: 1,
    });
    expect(store().phase).toBe('synthesizing');
    expect(activations()).toHaveLength(0);

    await run.deliver(new Float32Array([0.1]), {
      chunkIndex: 1,
      totalChunks: 2,
      duration: 1,
    });
    await run.end();
    expect(activations()).toHaveLength(1);
    expect(activationOrder()).toBeLessThan(
      player.enqueue.mock.invocationCallOrder[0]!
    );
    player.finishPlayback();
    await reading;
  });

  it('never touches the session when the reading is stopped before any audio', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const reading = store().toggle(7, PLAN);
    await flush();
    const stopping = store().stop();
    await run.deliver();
    await Promise.all([stopping, reading]);
    expect(AudioManager.setAudioSessionActivity).not.toHaveBeenCalled();
    expect(AudioManager.setAudioSessionOptions).not.toHaveBeenCalled();
  });

  it('does not take the session from dictation that started during the preparation', async () => {
    useSettingsStore.setState({
      readAloudSpeedByConfig: { 'ios:balanced': 2 },
    });
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const reading = store().toggle(7, PLAN);
    await run.deliver(new Float32Array([0.1]), {
      chunkIndex: 0,
      totalChunks: 2,
      duration: 1,
    });
    useSTTStore.getState().claimAudioSession();
    await run.deliver();
    await reading;
    expect(AudioManager.setAudioSessionActivity).not.toHaveBeenCalled();
  });

  it('takes it again just before a replay is heard', async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await run.deliver(new Float32Array([0.1]), SINGLE_CHUNK);
    await run.end();
    player.finishPlayback();
    await reading;
    (AudioManager.setAudioSessionActivity as jest.Mock).mockClear();

    const again = fakePlayer();
    mockPlayer.mockReturnValue(again);
    const replaying = store().replay();
    await flush();
    await flush();
    expect(activations()).toHaveLength(1);
    expect(activationOrder()).toBeLessThan(
      again.enqueue.mock.invocationCallOrder[0]!
    );
    again.finishPlayback();
    await replaying;
  });
});

describe('stopping a reading whose audio is all there', () => {
  const playToTheEnd = async (messageId = 7) => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReset();
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(messageId, PLAN);
    await run.deliver(new Float32Array([0.1]), SINGLE_CHUNK);
    await run.end();
    return { reading, player };
  };

  it('keeps it for listening again but shows it stopped when its speaker is tapped', async () => {
    const { reading } = await playToTheEnd();
    await store().toggle(7, PLAN);
    await reading;
    expect(store().phase).toBe('idle');

    mockCreate.mockClear();
    const again = fakePlayer();
    mockPlayer.mockReturnValue(again);
    const replaying = store().toggle(7, PLAN);
    await flush();
    await flush();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(again.enqueue).toHaveBeenCalled();
    again.finishPlayback();
    await replaying;
  });

  it('does not keep what was still being made when its speaker is tapped', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const reading = store().toggle(7, PLAN);
    await run.deliver(new Float32Array([0.1]), {
      chunkIndex: 0,
      totalChunks: 3,
      duration: 1,
    });
    const tapping = store().toggle(7, PLAN);
    await run.deliver();
    await Promise.all([tapping, reading]);
    expect(store().phase).toBe('idle');
  });

  it('is still cleared by the close button', async () => {
    const { reading } = await playToTheEnd();
    await store().stop();
    await reading;
    expect(store().phase).toBe('idle');
  });

  it('is still cleared by reading another message', async () => {
    const { reading } = await playToTheEnd();
    const other = fakeRun();
    mockCreate.mockResolvedValue(other.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const next = store().toggle(8, PLAN);
    await other.deliver();
    await reading.catch(() => {});
    const stopping = store().stop();
    await other.deliver();
    await Promise.all([stopping, next]);
    expect(store().phase).toBe('idle');
    mockCreate.mockClear();
    await store().replay();
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe('listening to an answer from its speaker button', () => {
  beforeEach(() => {
    useReadAloudStore.setState({ downloadPrompt: null });
  });

  it('asks to download the voice first instead of starting a silent download', async () => {
    (isReadAloudModelDownloaded as jest.Mock).mockResolvedValue(false);
    await store().listen(7, PLAN);
    expect(store().downloadPrompt).toEqual({ messageId: 7, plan: PLAN });
    expect(store().phase).toBe('idle');
    expect(localReadAloudModel).not.toHaveBeenCalled();
  });

  it('starts reading right away when the voice is already downloaded', async () => {
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    const reading = store().listen(7, PLAN);
    await flush();
    expect(store().downloadPrompt).toBeNull();
    expect(store().messageId).toBe(7);
    expect(store().phase).toBe('preparing');
    await run.deliver();
    await run.end();
    player.finishPlayback();
    await reading;
    expect(store().phase).toBe('finished');
  });

  it('says the model is busy instead of offering a download it could not use yet', async () => {
    (isReadAloudModelDownloaded as jest.Mock).mockResolvedValue(false);
    useLLMStore.setState({ isGenerating: true });
    await store().listen(7, PLAN);
    expect(store().downloadPrompt).toBeNull();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: READ_ALOUD_BUSY_MESSAGE })
    );
  });

  it('does not ask again while the voice is still downloading', async () => {
    const download = pendingDownload();
    const started = store().toggle(7, PLAN);
    await flush();
    await store().toggle(7, PLAN);
    await started;

    const reading = store().listen(8, PLAN);
    await flush();
    expect(store().downloadPrompt).toBeNull();
    expect(store().phase).toBe('downloading');

    await store().stop();
    await reading;
    download.finish({ name: 'reverb' });
    await flush();
  });

  it('does not ask for the whole model again when only this language voice is missing', async () => {
    (isReadAloudDownloaded as jest.Mock).mockResolvedValue(false);
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    const reading = store().listen(7, PLAN);
    await flush();
    expect(store().downloadPrompt).toBeNull();
    expect(localReadAloudModel).toHaveBeenCalledWith(
      PLAN.voice,
      expect.any(Function)
    );
    await run.deliver();
    await run.end();
    player.finishPlayback();
    await reading;
    expect(store().phase).toBe('finished');
  });

  it('forgets the question once the sheet closes', async () => {
    (isReadAloudModelDownloaded as jest.Mock).mockResolvedValue(false);
    await store().listen(7, PLAN);
    store().closeDownloadPrompt();
    expect(store().downloadPrompt).toBeNull();
  });
});

describe('downloading the voice before the first reading', () => {
  const failingDownload = () => {
    (isReadAloudDownloaded as jest.Mock).mockResolvedValue(false);
    (isReadAloudModelDownloaded as jest.Mock).mockResolvedValue(false);
    const download = { fail: (() => {}) as (error: Error) => void };
    (localReadAloudModel as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          download.fail = reject;
        })
    );
    return download;
  };

  beforeEach(() => {
    useReadAloudStore.setState({ downloadPrompt: null, voiceDownload: null });
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('fetches the voice next to the chat model downloads instead of pausing them', async () => {
    const download = pendingDownload();

    const fetched = store().downloadVoice(PLAN.voice);
    await flush();
    expect(localReadAloudModel).toHaveBeenCalledWith(
      PLAN.voice,
      expect.any(Function)
    );
    expect(pauseModelDownloadsWhile).not.toHaveBeenCalled();

    download.finish({ name: 'reverb' });
    await expect(fetched).resolves.toBe(true);
  });

  it('still puts a voice a reading waits for ahead of the chat model downloads', async () => {
    const download = pendingDownload();

    const reading = store().toggle(7, PLAN);
    await flush();
    expect(pauseModelDownloadsWhile).toHaveBeenCalledTimes(1);

    await store().stop();
    await reading;
    download.finish({ name: 'reverb' });
    await flush();
  });

  it('shows its progress and clears it once the files are in', async () => {
    const download = pendingDownload();

    const fetched = store().downloadVoice(PLAN.voice);
    await flush();
    expect(store().voiceDownload).toEqual({ voice: PLAN.voice, progress: 0 });
    download.report(0.4);
    expect(store().voiceDownload).toEqual({
      voice: PLAN.voice,
      progress: 0.4,
    });

    download.finish({ name: 'reverb' });
    await fetched;
    expect(store().voiceDownload).toBeNull();
  });

  it('downloads nothing when the voice is already on the phone', async () => {
    await expect(store().downloadVoice(PLAN.voice)).resolves.toBe(true);
    expect(localReadAloudModel).not.toHaveBeenCalled();
    expect(store().voiceDownload).toBeNull();
  });

  it('lets the speaker button join the download instead of asking for it again', async () => {
    const download = pendingDownload();
    const fetched = store().downloadVoice(PLAN.voice);
    await flush();

    const reading = store().listen(7, PLAN);
    await flush();
    expect(store().downloadPrompt).toBeNull();
    expect(store().phase).toBe('downloading');

    await store().stop();
    await reading;
    download.finish({ name: 'reverb' });
    await fetched;
    expect(localReadAloudModel).toHaveBeenCalledTimes(1);
  });

  it('cancels the fetch and reports the voice as not downloaded', async () => {
    const download = failingDownload();
    const fetched = store().downloadVoice(PLAN.voice);
    await flush();

    await store().cancelVoiceDownload();
    expect(cancelReadAloudFetch).toHaveBeenCalledWith(
      PLAN.voice,
      expect.any(Function)
    );
    expect(store().voiceDownload).toBeNull();

    download.fail(new Error('cancelled'));
    await expect(fetched).resolves.toBe(false);
    expect(Toast.show).not.toHaveBeenCalled();
  });

  it('asks for the voice again from the speaker button after a cancelled download', async () => {
    const download = failingDownload();
    const fetched = store().downloadVoice(PLAN.voice);
    await flush();
    await store().cancelVoiceDownload();

    await store().listen(7, PLAN);
    expect(store().downloadPrompt).toEqual({ messageId: 7, plan: PLAN });

    download.fail(new Error('cancelled'));
    await fetched;
  });

  it('leaves the fetch running when a reading is waiting for it', async () => {
    const download = pendingDownload();
    const fetched = store().downloadVoice(PLAN.voice);
    await flush();
    const reading = store().toggle(7, PLAN);
    await flush();

    await store().cancelVoiceDownload();
    expect(cancelReadAloudFetch).not.toHaveBeenCalled();
    expect(store().phase).toBe('downloading');

    await store().stop();
    await reading;
    download.finish({ name: 'reverb' });
    await fetched;
  });

  it('says how much space is missing when the phone runs out of it', async () => {
    const download = failingDownload();
    const fetched = store().downloadVoice(PLAN.voice);
    await flush();

    download.fail(new Error('No space left on device'));
    await expect(fetched).resolves.toBe(false);
    await flush();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'defaultToast' })
    );
  });

  it('downloads nothing on a CPU the model cannot run on', async () => {
    (isReadAloudDownloaded as jest.Mock).mockResolvedValue(false);
    (refuseOnUnsupportedCpu as jest.Mock).mockRejectedValueOnce(
      new UnsupportedCpuError()
    );

    await expect(store().downloadVoice(PLAN.voice)).resolves.toBe(false);
    expect(localReadAloudModel).not.toHaveBeenCalled();
  });
});

describe('keeping the voice warm for live reading', () => {
  const readToEnd = async (messageId: number, run: FakeRun) => {
    const player = fakePlayer();
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(messageId, PLAN);
    await run.deliver();
    await run.end();
    player.finishPlayback();
    await reading;
  };

  it('keeps one voice model loaded across answers while autoplay is on', async () => {
    useSettingsStore.setState({ readAloudAuto: true });
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);

    await readToEnd(7, run);
    await readToEnd(8, run);
    await flush();

    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(run.module.dispose).not.toHaveBeenCalled();

    store().releaseLive();
    await flush();
    expect(run.module.dispose).toHaveBeenCalledTimes(1);
  });

  describe('while the app is in the background', () => {
    const appStateBefore = AppState.currentState;
    const moveApp = (state: typeof AppState.currentState) => {
      AppState.currentState = state;
    };

    afterEach(() => moveApp(appStateBefore));

    it('lets the voice model go after a reading that ended in the background', async () => {
      useSettingsStore.setState({ readAloudAuto: true });
      const run = fakeRun();
      mockCreate.mockResolvedValue(run.module);
      moveApp('background');

      await readToEnd(7, run);
      await flush();

      expect(run.module.dispose).toHaveBeenCalledTimes(1);
    });

    it('does not load the voice model ahead of an answer', async () => {
      useSettingsStore.setState({ readAloudAuto: true });
      moveApp('background');

      await store().prewarmLive();

      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('loads the voice model ahead of an answer once the app is back', async () => {
      useSettingsStore.setState({ readAloudAuto: true });
      mockCreate.mockResolvedValue(fakeRun().module);
      moveApp('background');
      await store().prewarmLive();
      moveApp('active');

      await store().prewarmLive();

      expect(mockCreate).toHaveBeenCalledTimes(1);
      store().releaseLive();
      await flush();
    });
  });

  it('runs the voice model on its own thread, apart from the chat model', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);

    await readToEnd(7, run);

    expect(mockCreate.mock.calls[0][1]).toEqual(expect.anything());
  });
});

describe('reading an answer while it is being written', () => {
  const secondsOfAudio = (seconds: number) => new Float32Array(24000 * seconds);
  const chunkOf = (chunkIndex: number, totalChunks: number) => ({
    chunkIndex,
    totalChunks,
    duration: 1,
  });

  beforeEach(async () => {
    store().releaseLive();
    await flush();
  });

  const startLive = async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    expect(await store().beginLive(() => true)).toBe(true);
    store().feedLive('The first sentence is here. And then a second one');
    for (let i = 0; i < 6; i += 1) await flush();
    return run;
  };

  it('speaks the first words of a live answer in the language it was expected in', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    await store().beginLive(() => true, 'en');
    store().feedLive('To brew good tea, use a fresh, high-quality. Heat');
    for (let i = 0; i < 6; i += 1) await flush();

    expect(run.module.synthesize).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ language: 'en' })
    );
    const stopping = store().stop();
    await run.end();
    await stopping;
  });

  it('does not read the finished answer again after the listener stopped it mid-answer', async () => {
    const run = await startLive();
    await run.deliver(secondsOfAudio(1), chunkOf(0, 2));

    const dismissing = store().dismiss();
    await run.end();
    await dismissing;

    expect(
      store().closeLive({ id: 3, content: 'The first sentence is here. More.' })
    ).toBe(true);
  });

  it('remembers how fast the live voice was made, so a phone that falls behind can read whole answers instead', async () => {
    const run = await startLive();
    await run.deliver(secondsOfAudio(1), chunkOf(0, 2));
    await run.deliver(secondsOfAudio(1), chunkOf(1, 2));
    await run.end();
    store().closeLive({
      id: 3,
      content: 'The first sentence is here. And then a second one.',
    });
    await run.end();
    for (let i = 0; i < 6; i += 1) await flush();

    expect(
      useSettingsStore.getState().readAloudSpeedByConfig['ios:live']
    ).toEqual(expect.any(Number));
  });

  it('reads an answer that was already written through the live voice without taking it for the live speed', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    useSettingsStore.setState({
      readAloudQuality: 'auto',
      readAloudSpeedByConfig: { 'ios:live': 1.1 },
    });

    await store().readWrittenAnswer({
      id: 4,
      content: 'The whole answer is here. It was written before reading.',
    });
    for (let i = 0; i < 6; i += 1) await flush();
    await run.deliver(secondsOfAudio(1), chunkOf(0, 2));
    await run.deliver(secondsOfAudio(1), chunkOf(1, 2));
    await run.end();
    for (let i = 0; i < 6; i += 1) await flush();

    expect(store().messageId).toBe(4);
    expect(run.module.synthesize.mock.calls[0][0]).toBe(
      'The whole answer is here. It was written before reading.'
    );
    expect(run.module.synthesize.mock.calls[0][1].sampling.steps).toBe(
      READ_ALOUD_QUALITY_STEPS.fast
    );
    expect(useSettingsStore.getState().readAloudSpeedByConfig['ios:live']).toBe(
      1.1
    );
  });

  it('leaves the finished answer to autoplay when no live reading was started for it', () => {
    expect(store().closeLive({ id: 3, content: 'An answer.' })).toBe(false);
  });

  const settle = async () => {
    for (let i = 0; i < 6; i += 1) await flush();
  };
  const spokenSegments = (run: FakeRun) =>
    run.module.synthesize.mock.calls.map(([text]) => text);
  const speakSegment = async (run: FakeRun) => {
    await run.deliver(secondsOfAudio(1), chunkOf(0, 1));
    await run.end();
    await settle();
  };
  const liveReadingOf = async (written: string) => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    await store().beginLive(() => true);
    store().feedLive(written);
    await settle();
    return run;
  };

  it('reads the rest of an answer whose markup, once closed, changes the text already spoken', async () => {
    const run = await liveReadingOf('*Please be careful here. The first');
    await speakSegment(run);

    store().closeLive({
      id: 3,
      content: '*Please be careful here. The first part arrives now.*',
    });
    await settle();
    await speakSegment(run);

    expect(spokenSegments(run)).toEqual([
      '*Please be careful here.',
      'The first part arrives now.',
    ]);
  });

  it('says nothing more when the finished answer was cut back to what was already spoken', async () => {
    const run = await liveReadingOf(
      'The answer starts here. It repeats itself. It repeats itself. It'
    );
    await speakSegment(run);

    store().closeLive({
      id: 3,
      content: 'The answer starts here. It repeats itself.',
    });
    await settle();
    await speakSegment(run);

    expect(spokenSegments(run)).toEqual([
      'The answer starts here.',
      'It repeats itself. It repeats itself.',
    ]);
  });

  describe('holding title and digest runs only while live speech is made', () => {
    it('holds them while the answer is being read as it is written', async () => {
      const run = await liveReadingOf('The first sentence is here. And then');

      expect(ongoingSpeechSynthesis()).not.toBeNull();

      store().closeLive(null);
      await run.end();
      await settle();
    });

    it('lets them go once the last segment of a written answer is made, before playback ends', async () => {
      const run = await liveReadingOf('The first sentence is here. And then');
      await speakSegment(run);
      store().closeLive({
        id: 3,
        content: 'The first sentence is here. And then the end.',
      });
      await settle();
      await speakSegment(run);

      expect(store().phase).not.toBe('idle');
      expect(ongoingSpeechSynthesis()).toBeNull();
    });

    it('lets them go when the turn ends without an answer to read', async () => {
      const run = await liveReadingOf('The first sentence is here. And then');

      expect(store().closeLive(null)).toBe(true);
      await run.end();
      await settle();

      expect(store().phase).toBe('idle');
      expect(ongoingSpeechSynthesis()).toBeNull();
    });

    it('lets them go when the app goes to the background, and does not read the answer again after', async () => {
      const run = await liveReadingOf('The first sentence is here. And then');

      appStateHandler?.('background');
      await run.end();
      await settle();

      expect(ongoingSpeechSynthesis()).toBeNull();
      expect(
        store().closeLive({ id: 3, content: 'The first sentence is here.' })
      ).toBe(true);
    });

    it('lets them go when the owner stops the reading mid-answer', async () => {
      const run = await liveReadingOf('The first sentence is here. And then');

      const stopping = store().stop();
      await run.end();
      await stopping;

      expect(ongoingSpeechSynthesis()).toBeNull();
    });
  });
});

describe('what keeps the live voice model loaded', () => {
  const POLISH =
    'Dzisiaj pogoda jest bardzo ładna i słoneczna. Jutro będzie padać deszcz.';
  const settle = async () => {
    for (let i = 0; i < 6; i += 1) await flush();
  };

  beforeEach(async () => {
    useSettingsStore.setState({ readAloudAuto: true });
    (localReadAloudModel as jest.Mock).mockImplementation(
      async (voice: string) => ({ name: 'reverb', voices: { [voice]: voice } })
    );
    store().releaseLive();
    await flush();
  });

  afterEach(() => {
    (localReadAloudModel as jest.Mock).mockImplementation(async () => ({
      name: 'reverb',
    }));
  });

  const readLive = async (content: string, run = fakeRun()) => {
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    await store().beginLive(() => true);
    store().closeLive({ id: 3, content });
    await settle();
    await run.deliver();
    await run.end();
    await settle();
    player.finishPlayback();
    await settle();
    return run;
  };

  it('loads the voice of a language other than English once for answers read one after another', async () => {
    const run = await readLive(POLISH);
    await readLive(POLISH, run);

    expect(mockCreate.mock.calls.map(([files]) => files.voices)).toEqual([
      { en_female_narrator: 'en_female_narrator' },
      { pl_male_standard: 'pl_male_standard' },
    ]);
  });

  it('keeps the voice of the last answer when a chat screen warms the live voice again', async () => {
    const run = await readLive(POLISH);
    mockCreate.mockClear();
    run.module.dispose.mockClear();

    await store().prewarmLive();

    expect(mockCreate).not.toHaveBeenCalled();
    expect(run.module.dispose).not.toHaveBeenCalled();
  });

  it('lets the model go when the voice files are removed', async () => {
    const run = await readLive('The weather is sunny today. It is warm.');

    store().forgetVoiceFiles();
    await flush();

    expect(run.module.dispose).toHaveBeenCalledTimes(1);
  });

  it('does not load the model when autoplay was turned off while warming was still looking for the files', async () => {
    let filesChecked!: (downloaded: boolean) => void;
    (isReadAloudDownloaded as jest.Mock).mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          filesChecked = resolve;
        })
    );
    const warming = store().prewarmLive();
    await flush();

    useSettingsStore.setState({ readAloudAuto: false });
    store().releaseLive();
    filesChecked(true);
    await warming;

    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('does not unload the model of a reading in progress to warm the live voice', async () => {
    const reading = fakeRun();
    mockCreate.mockResolvedValue(reading.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const playing = store().toggle(7, {
      text: POLISH,
      language: 'pl',
      voice: 'pl_male_standard',
    });
    await settle();

    await store().prewarmLive();
    await flush();

    expect(reading.module.dispose).not.toHaveBeenCalled();
    const stopping = store().stop();
    await reading.end();
    await Promise.all([stopping, playing]);
  });
});
