import { Platform } from 'react-native';
import Toast from 'react-native-toast-message';
import { createReverbTextToSpeech } from 'react-native-executorch';
import { useLLMStore } from '../store/llmStore';
import {
  READ_ALOUD_FAILED_MESSAGE,
  useReadAloudStore,
} from '../store/readAloudStore';
import { useSettingsStore } from '../store/settingsStore';
import { pauseModelDownloadsWhile } from '../store/modelStore';
import { createPcmPlayer } from '../utils/pcmPlayer';
import {
  isReadAloudDownloaded,
  localReadAloudModel,
} from '../utils/readAloudModelFiles';
import { autoPrimaryBackend } from '../utils/readAloudEngines';
import { resetAlternativeEngineBlock } from '../utils/readAloudEffective';
import { currentSpeedVerdict } from '../utils/readAloudSupport';
import { READ_ALOUD_ENGINE_TRIAL_MESSAGE } from '../constants/read-aloud';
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

jest.mock('../utils/readAloudEngines', () => ({
  ...jest.requireActual('../utils/readAloudEngines'),
  autoPrimaryBackend: jest.fn(() => 'cpu'),
}));

jest.mock('../utils/readAloudModelFiles', () => ({
  cancelReadAloudFetch: jest.fn(async () => 'landed'),
  isReadAloudDownloaded: jest.fn(async () => true),
  localReadAloudModel: jest.fn(),
  readAloudDownloadBytes: jest.fn(() => 400_000_000),
}));

const TEXT =
  'The first sentence is short and clear. The second one is a bit longer than that. A third sentence follows after that, with a few more words to say.';
const PLAN: ReadAloudPlan = {
  text: TEXT,
  language: 'en',
  voice: 'en_female_narrator',
};

const libraryError = (code: string, message = 'native failure') =>
  Object.assign(new Error(message), { name: 'RnExecuTorchError', code });

type Step = { factor: number; chunks: number } | Error;
type Plan = (call: number) => Step;

const FAST_ENOUGH: Step = { factor: 0.4, chunks: 3 };
const TOO_SLOW: Step = { factor: 1.2, chunks: 3 };

let clock = 0;
const stepsUsed: Record<string, number[]> = {};
const enginesUsed: string[] = [];

const moduleFor = (engine: string, plan: Plan) => {
  let calls = 0;
  stepsUsed[engine] = [];
  return {
    synthesize: jest.fn(async function* (_text: string, options: any) {
      const step = plan(calls++);
      if (step instanceof Error) throw step;
      stepsUsed[engine]!.push(options.sampling.steps);
      for (let index = 0; index < step.chunks; index += 1) {
        clock += step.factor * 1000;
        yield {
          audio: new Float32Array([0.1]),
          sampleRate: 24000,
          duration: 1,
          chunkIndex: index,
          totalChunks: step.chunks,
        };
      }
    }),
    synthesizeStop: jest.fn(),
    dispose: jest.fn(),
  };
};

const scriptEngines = (plans: Record<string, Plan>) => {
  (createReverbTextToSpeech as jest.Mock).mockImplementation(
    async (files: { engine: string }) => {
      enginesUsed.push(files.engine);
      return moduleFor(
        files.engine,
        plans[files.engine] ?? (() => FAST_ENOUGH)
      );
    }
  );
};

const player = () => ({
  enqueue: jest.fn(),
  elapsedSeconds: jest.fn(() => 0),
  finish: jest.fn(async () => {}),
  pause: jest.fn(async () => {}),
  resume: jest.fn(async () => {}),
  stop: jest.fn(async () => {}),
});

const settings = () => useSettingsStore.getState();
let nextMessageId = 1;
const read = () => useReadAloudStore.getState().toggle(nextMessageId++, PLAN);
const toastTexts = () =>
  (Toast.show as jest.Mock).mock.calls.map(([options]) => options.text1);

beforeEach(() => {
  jest.clearAllMocks();
  clock = 0;
  enginesUsed.length = 0;
  resetAlternativeEngineBlock();
  jest.spyOn(performance, 'now').mockImplementation(() => clock);
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  (autoPrimaryBackend as jest.Mock).mockReturnValue('cpu');
  (createPcmPlayer as jest.Mock).mockImplementation(() => player());
  (isReadAloudDownloaded as jest.Mock).mockResolvedValue(true);
  (localReadAloudModel as jest.Mock).mockImplementation(
    async (
      _voice: string,
      _progress: unknown,
      _enc: boolean,
      engine: string
    ) => ({
      name: 'reverb',
      engine,
    })
  );
  useLLMStore.setState({
    isGenerating: false,
    isProcessingPrompt: false,
    isBenchmarking: false,
    isLoading: false,
  });
  useSettingsStore.setState({
    readAloudSpeed: 1,
    readAloudQuality: 'auto',
    readAloudEngine: 'auto',
    readAloudVoices: {},
    readAloudSpeedByConfig: {},
    readAloudFailedEngines: [],
    readAloudSlowNoticeShown: false,
    readAloudTooSlowNoticeShown: false,
    readAloudEngineTrialNoticeShown: false,
    readAloudUseAnyway: false,
  });
});

afterEach(async () => {
  await useReadAloudStore.getState().stop();
  jest.restoreAllMocks();
});

describe('quality under auto', () => {
  it('switches the remainder to fast when the opener cannot keep up, recording each quality under its own key', async () => {
    scriptEngines({
      auto: (call) => (call === 0 ? { factor: 1.2, chunks: 1 } : FAST_ENOUGH),
    });
    await read();

    expect(stepsUsed.auto).toEqual([6, 4]);
    const factors = settings().readAloudSpeedByConfig;
    expect(factors['ios:balanced']).toBeCloseTo(1.2);
    expect(factors['ios:fast']).toBeCloseTo(0.4);
  });

  it('keeps balanced for the whole reading when the opener keeps up', async () => {
    scriptEngines({ auto: () => FAST_ENOUGH });
    await read();
    expect(stepsUsed.auto).toEqual([6, 6]);
    expect(settings().readAloudSpeedByConfig['ios:fast']).toBeUndefined();
  });

  it('keeps balanced on a first reading whose opener, warm-up included, is above 0.8 but not above 1', async () => {
    scriptEngines({
      auto: (call) => (call === 0 ? { factor: 0.9, chunks: 1 } : FAST_ENOUGH),
    });
    await read();
    expect(stepsUsed.auto).toEqual([6, 6]);
  });

  it('lowers to fast for an opener above 0.8 once balanced has been measured', async () => {
    settings().recordReadAloudSpeed('ios:balanced', 0.7);
    scriptEngines({
      auto: (call) => (call === 0 ? { factor: 0.9, chunks: 1 } : FAST_ENOUGH),
    });
    await read();
    expect(stepsUsed.auto).toEqual([6, 4]);
  });

  it('starts the next reading at fast', async () => {
    scriptEngines({ auto: () => FAST_ENOUGH });
    settings().recordReadAloudSpeed('ios:balanced', 1.2);
    await read();
    expect(stepsUsed.auto).toEqual([4, 4]);
  });

  it('leaves an explicit quality alone however slow it is', async () => {
    useSettingsStore.setState({ readAloudQuality: 'balanced' });
    scriptEngines({ auto: () => TOO_SLOW });
    await read();
    expect(stepsUsed.auto).toEqual([6, 6]);
  });
});

describe('engine under auto on Android', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
  });

  const SLOW_PRIMARY = { 'cpu:balanced': 2, 'cpu:fast': 2 };
  const enginesFetched = () =>
    (localReadAloudModel as jest.Mock).mock.calls.map((call) => call[3]);

  it('starts on the library default', async () => {
    scriptEngines({});
    await read();
    expect(enginesFetched()).toEqual(['cpu']);
  });

  it('tries the alternative once, says so once, then keeps the faster engine', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { ...SLOW_PRIMARY } });
    scriptEngines({
      gpu: () => ({ factor: 2.5, chunks: 3 }),
      cpu: () => TOO_SLOW,
    });

    await read();
    await read();
    await read();

    expect(enginesFetched()).toEqual(['gpu', 'cpu', 'cpu']);
    expect(
      toastTexts().filter((text) => text === READ_ALOUD_ENGINE_TRIAL_MESSAGE)
    ).toHaveLength(1);
  });

  it('never tries the alternative on a phone that is slow but not too slow (S20 FE story)', async () => {
    useSettingsStore.setState({
      readAloudSpeedByConfig: { 'cpu:balanced': 2, 'cpu:fast': 0.9 },
    });
    scriptEngines({ cpu: () => ({ factor: 0.9, chunks: 3 }) });
    await read();
    await read();
    expect(enginesFetched()).toEqual(['cpu', 'cpu']);
    expect(toastTexts()).not.toContain(READ_ALOUD_ENGINE_TRIAL_MESSAGE);
  });

  it('moves to the alternative for good when it is faster', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { ...SLOW_PRIMARY } });
    scriptEngines({ gpu: () => FAST_ENOUGH });
    await read();
    await read();
    expect(enginesFetched()).toEqual(['gpu', 'gpu']);
  });

  it('keeps the primary in use when the alternative cannot be downloaded', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { ...SLOW_PRIMARY } });
    scriptEngines({ cpu: () => TOO_SLOW });
    (localReadAloudModel as jest.Mock).mockImplementation(
      async (_v: string, _p: unknown, _e: boolean, engine: string) => {
        if (engine === 'gpu') throw new Error('network down');
        return { name: 'reverb', engine };
      }
    );

    await read();
    await read();

    expect(enginesUsed).toEqual(['cpu', 'cpu']);
    expect(toastTexts()).not.toContain(READ_ALOUD_FAILED_MESSAGE);
    expect(settings().readAloudSpeedByConfig['gpu:balanced']).toBeUndefined();
    expect(settings().readAloudFailedEngines).toEqual([]);
  });

  it('offers the alternative again after the user cancelled its trial download', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { ...SLOW_PRIMARY } });
    scriptEngines({ cpu: () => TOO_SLOW, gpu: () => FAST_ENOUGH });
    let abort!: (error: Error) => void;
    (localReadAloudModel as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          abort = reject;
        })
    );

    const cancelled = read();
    await new Promise<void>((resolve) => setImmediate(resolve));
    const stopping = useReadAloudStore.getState().stop();
    abort(new Error('download cancelled'));
    await Promise.all([stopping, cancelled]);
    expect(enginesUsed).toEqual([]);

    await read();
    expect(enginesFetched()).toEqual(['gpu', 'gpu']);
    expect(enginesUsed).toEqual(['gpu']);
  });

  it('offers the alternative again after the speed is forgotten', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { ...SLOW_PRIMARY } });
    scriptEngines({ cpu: () => TOO_SLOW });
    (localReadAloudModel as jest.Mock).mockImplementationOnce(async () => {
      throw new Error('network down');
    });
    await read();
    expect(enginesUsed).toEqual(['cpu']);

    useSettingsStore.setState({ readAloudSpeedByConfig: { ...SLOW_PRIMARY } });
    await read();
    expect(enginesUsed).toEqual(['cpu', 'cpu']);

    settings().forgetReadAloudSpeed('cpu:balanced');
    useSettingsStore.setState({ readAloudSpeedByConfig: { ...SLOW_PRIMARY } });
    scriptEngines({ cpu: () => TOO_SLOW, gpu: () => FAST_ENOUGH });
    await read();
    expect(enginesUsed).toEqual(['cpu', 'cpu', 'gpu']);
  });

  it('does not mark the alternative unusable when the download ran out of storage', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { ...SLOW_PRIMARY } });
    scriptEngines({ cpu: () => TOO_SLOW });
    (localReadAloudModel as jest.Mock).mockImplementation(
      async (_v: string, _p: unknown, _e: boolean, engine: string) => {
        if (engine === 'gpu') throw new Error('ENOSPC: no space left');
        return { name: 'reverb', engine };
      }
    );
    await read();
    expect(enginesUsed).toEqual(['cpu']);
    expect(settings().readAloudFailedEngines).toEqual([]);
  });

  it('plays on the primary in the same reading when the alternative throws, and never tries it again', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { ...SLOW_PRIMARY } });
    scriptEngines({
      gpu: () =>
        libraryError('EXECUTION_FAILED', 'Resource deadlock would occur'),
      cpu: () => TOO_SLOW,
    });

    await read();
    expect(enginesUsed).toEqual(['gpu', 'cpu']);
    expect(toastTexts()).not.toContain(READ_ALOUD_FAILED_MESSAGE);
    expect(settings().readAloudFailedEngines).toEqual(['gpu']);

    await read();
    expect(enginesUsed).toEqual(['gpu', 'cpu', 'cpu']);
  });

  it('plays on the alternative when the primary throws', async () => {
    scriptEngines({
      cpu: () => libraryError('EXECUTION_FAILED'),
      gpu: () => FAST_ENOUGH,
    });
    await read();
    expect(enginesUsed).toEqual(['cpu', 'gpu']);
    expect(toastTexts()).not.toContain(READ_ALOUD_FAILED_MESSAGE);
    expect(settings().readAloudFailedEngines).toEqual(['cpu']);
  });

  it('shows the failure once when both engines throw, and reports it as unusable', async () => {
    scriptEngines({
      cpu: () => libraryError('EXECUTION_FAILED'),
      gpu: () => libraryError('LOAD_FAILED'),
    });
    await read();
    expect(enginesUsed).toEqual(['cpu', 'gpu']);
    expect(
      toastTexts().filter((text) => text === READ_ALOUD_FAILED_MESSAGE)
    ).toHaveLength(1);
    expect(currentSpeedVerdict()).toBe('unusable');
  });

  it.each([
    ['an invalid argument', () => libraryError('INVALID_ARGUMENT')],
    ['an invalid state', () => libraryError('INVALID_STATE')],
    ['a busy resource', () => libraryError('RESOURCE_BUSY')],
    ['an error of our own', () => new TypeError('x is undefined')],
  ])(
    'does not mark an engine failed for %s, and shows the failure once',
    async (_name, makeError) => {
      scriptEngines({ cpu: () => makeError(), gpu: () => FAST_ENOUGH });
      await read();
      expect(enginesUsed).toEqual(['cpu']);
      expect(settings().readAloudFailedEngines).toEqual([]);
      expect(
        toastTexts().filter((text) => text === READ_ALOUD_FAILED_MESSAGE)
      ).toHaveLength(1);
    }
  );

  it('shows one failure per tap and loads nothing again when both engines are unusable', async () => {
    useSettingsStore.setState({ readAloudFailedEngines: ['cpu', 'gpu'] });
    scriptEngines({ cpu: () => libraryError('EXECUTION_FAILED') });

    await read();
    await read();

    expect(enginesUsed).toEqual(['cpu', 'cpu']);
    expect(
      toastTexts().filter((text) => text === READ_ALOUD_FAILED_MESSAGE)
    ).toHaveLength(2);
    expect(localReadAloudModel).toHaveBeenCalledTimes(2);
    expect(pauseModelDownloadsWhile).not.toHaveBeenCalled();
    expect(settings().readAloudFailedEngines).toEqual(['cpu', 'gpu']);
  });

  it('leaves an explicit engine alone when it throws', async () => {
    useSettingsStore.setState({ readAloudEngine: 'gpu' });
    scriptEngines({ gpu: () => libraryError('EXECUTION_FAILED') });
    await read();
    expect(enginesUsed).toEqual(['gpu']);
    expect(toastTexts()).toContain(READ_ALOUD_FAILED_MESSAGE);
    expect(settings().readAloudFailedEngines).toEqual([]);
  });

  it('marks nothing when the user stops the reading', async () => {
    let fail!: (error: Error) => void;
    (createReverbTextToSpeech as jest.Mock).mockImplementation(async () => ({
      synthesize: jest.fn(async function* () {
        await new Promise((_resolve, reject) => {
          fail = reject;
        });
        yield undefined;
      }),
      synthesizeStop: jest.fn(),
      dispose: jest.fn(),
    }));
    const reading = read();
    await new Promise<void>((resolve) => setImmediate(resolve));
    const stopping = useReadAloudStore.getState().stop();
    fail(new Error('interrupted'));
    await Promise.all([stopping, reading]);
    expect(settings().readAloudFailedEngines).toEqual([]);
    expect(toastTexts()).toEqual([]);
  });
});
