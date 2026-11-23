import { AppState } from 'react-native';
import Toast from 'react-native-toast-message';
import { createReverbTextToSpeech } from 'react-native-executorch';
import { useLLMStore } from '../store/llmStore';
import {
  READ_ALOUD_FAILED_MESSAGE,
  useReadAloudStore,
} from '../store/readAloudStore';
import { useSTTStore } from '../store/sttStore';
import {
  READ_ALOUD_PREVIEW_SLOT,
  READ_ALOUD_BUSY_MESSAGE,
} from '../constants/read-aloud';
import { saveCustomVoice } from '../utils/customVoices';
import { setCreatingVoice } from '../utils/voiceCreationLock';
import { useSettingsStore } from '../store/settingsStore';
import { createPcmPlayer } from '../utils/pcmPlayer';
import {
  cancelReadAloudFetch,
  isReadAloudDownloaded,
  localReadAloudModel,
} from '../utils/readAloudModelFiles';
import type { ReadAloudPlan } from '../utils/readAloudPlan';

jest.mock('../store/llmStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useLLMStore: create(() => ({
      isGenerating: false,
      isProcessingPrompt: false,
      isBenchmarking: false,
      isLoading: false,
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

jest.mock('../utils/pcmPlayer', () => ({ createPcmPlayer: jest.fn() }));

jest.mock('../utils/readAloudModelFiles', () => ({
  cancelReadAloudFetch: jest.fn(async () => 'landed'),
  isReadAloudDownloaded: jest.fn(async () => true),
  localReadAloudModel: jest.fn(async () => ({ name: 'reverb' })),
  readAloudDownloadBytes: jest.fn(() => 400_000_000),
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
    finish: jest.fn(() => drained),
    pause: jest.fn(async () => {}),
    resume: jest.fn(async () => {}),
    stop: jest.fn(async () => release()),
    finishPlayback: () => release(),
  };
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
  useLLMStore.setState({
    isGenerating: false,
    isProcessingPrompt: false,
    isBenchmarking: false,
    isLoading: false,
  });
  useSettingsStore.setState({
    readAloudSpeed: 1,
    readAloudQuality: 'balanced',
  });
  (isReadAloudDownloaded as jest.Mock).mockResolvedValue(true);
});

afterEach(async () => {
  await store().stop();
});

describe('reading with a custom voice', () => {
  const CODES = BigInt64Array.from(
    new Array(16).fill(0).map((_, i) => 9007199254740993n + BigInt(i))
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
    setCreatingVoice(true);
    await store().toggle(7, PLAN);
    setCreatingVoice(false);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: READ_ALOUD_BUSY_MESSAGE })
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
    expect(store().phase).toBe('idle');
    expect(store().messageId).toBeNull();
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

  it('shows download progress and cancels the download when stopped', async () => {
    (isReadAloudDownloaded as jest.Mock).mockResolvedValue(false);
    let failDownload!: (error: Error) => void;
    let reportProgress!: (progress: number) => void;
    (localReadAloudModel as jest.Mock).mockImplementationOnce(
      (_voice: string, onProgress: (progress: number) => void) => {
        reportProgress = onProgress;
        return new Promise((_resolve, reject) => {
          failDownload = reject;
        });
      }
    );

    const reading = store().toggle(7, PLAN);
    await flush();
    expect(store().phase).toBe('downloading');
    reportProgress(0.4);
    expect(store().downloadProgress).toBe(0.4);

    const stopping = store().toggle(7, PLAN);
    expect(store().phase).toBe('idle');
    expect(cancelReadAloudFetch).toHaveBeenCalledWith(
      PLAN.voice,
      expect.any(Function)
    );

    failDownload(new Error('interrupted'));
    await Promise.all([stopping, reading]);
    expect(Toast.show).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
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

      setCreatingVoice(true);
      await store().toggle(READ_ALOUD_PREVIEW_SLOT, PLAN);
      setCreatingVoice(false);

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
    expect(store().hasBuffered).toBe(false);

    listenersOf().onStarved();
    expect(store().phase).toBe('buffering');
    expect(store().hasBuffered).toBe(true);

    await run.deliver(undefined, { ...MULTI, chunkIndex: 1 });
    listenersOf().onFed();
    expect(store().phase).toBe('speaking');
    expect(store().hasBuffered).toBe(true);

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
    expect(store().hasBuffered).toBe(false);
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

  it('numbers chunks continuously across the opener and the remainder', async () => {
    const run = fakeRun();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(fakePlayer());
    const reading = store().toggle(7, {
      ...PLAN,
      text: 'The first sentence is short and clear. The second one is a bit longer than that. A third sentence follows after that, with a few more words to say.',
    });

    await run.deliver(undefined, SINGLE_CHUNK);
    expect(store().chunkIndex).toBe(0);
    expect(store().totalChunks).toBe(2);
    await run.end();

    await run.deliver(undefined, {
      chunkIndex: 0,
      totalChunks: 2,
      duration: 5,
    });
    expect(store().chunkIndex).toBe(1);
    expect(store().totalChunks).toBe(3);
    await run.deliver(undefined, {
      chunkIndex: 1,
      totalChunks: 2,
      duration: 5,
    });
    expect(store().chunkIndex).toBe(2);
    expect(store().totalChunks).toBe(3);

    await finishUp(run, reading);
  });

  it('records the real-time factor of the latest chunk and logs it once', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    const run = fakeRun();
    const player = fakePlayer();
    mockCreate.mockResolvedValue(run.module);
    mockPlayer.mockReturnValue(player);
    const reading = store().toggle(7, PLAN);
    await flush();
    jest.advanceTimersByTime(8000);
    await run.deliver(undefined, {
      chunkIndex: 0,
      totalChunks: 1,
      duration: 4,
    });
    jest.useRealTimers();

    expect(store().lastRealTimeFactor).toBeCloseTo(2, 5);
    await run.end();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('2.00'));

    player.finishPlayback();
    await reading;
    expect(store().lastRealTimeFactor).toBeCloseTo(2, 5);
    log.mockRestore();
  });
});
