import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Toast from 'react-native-toast-message';
import { createReverbTextToSpeech } from 'react-native-executorch';
import { useLLMStore } from '../store/llmStore';
import { useReadAloudStore } from '../store/readAloudStore';
import { useSettingsStore } from '../store/settingsStore';
import { createPcmPlayer } from '../utils/read-aloud/pcmPlayer';
import {
  isReadAloudDownloaded,
  localReadAloudModel,
} from '../utils/read-aloud/readAloudModelFiles';
import { currentSpeedVerdict } from '../utils/read-aloud/readAloudSupport';
import {
  READ_ALOUD_FAILED_MESSAGE,
  READ_ALOUD_TOO_SLOW_NOTICE_MESSAGE,
} from '../constants/copy/read-aloud';
import type { ReadAloudPlan } from '../utils/read-aloud/readAloudPlan';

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

jest.mock('../utils/read-aloud/pcmPlayer', () => ({
  createPcmPlayer: jest.fn(),
}));

jest.mock('../utils/read-aloud/readAloudModelFiles', () => ({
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
  useReadAloudStore.getState().forgetVoiceFiles();
  jest.spyOn(performance, 'now').mockImplementation(() => clock);
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  (createPcmPlayer as jest.Mock).mockImplementation(() => player());
  (isReadAloudDownloaded as jest.Mock).mockResolvedValue(true);
  (localReadAloudModel as jest.Mock).mockImplementation(async () => ({
    name: 'reverb',
    engine: 'auto',
  }));
  useLLMStore.setState({
    isGenerating: false,
    isProcessingPrompt: false,
    isBenchmarking: false,
    isLoading: false,
  });
  useSettingsStore.setState({
    readAloudSpeed: 1,
    readAloudQuality: 'auto',
    readAloudVoices: {},
    readAloudSpeedByConfig: {},
    readAloudSlowNoticeShown: false,
    readAloudTooSlowNoticeShown: false,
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
      auto: (call) => (call === 0 ? { factor: 1.2, chunks: 2 } : FAST_ENOUGH),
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

  it('neither lowers the quality nor records the warm-up of an opener of one chunk', async () => {
    scriptEngines({
      auto: (call) => (call === 0 ? { factor: 1.2, chunks: 1 } : FAST_ENOUGH),
    });
    await read();
    expect(stepsUsed.auto).toEqual([6, 6]);
    const factors = settings().readAloudSpeedByConfig;
    expect(factors['ios:balanced']).toBeCloseTo(0.4);
    expect(factors['ios:fast']).toBeUndefined();
  });

  it('lowers to fast for an opener above 0.8 past its warm-up chunk', async () => {
    scriptEngines({
      auto: (call) => (call === 0 ? { factor: 0.9, chunks: 2 } : FAST_ENOUGH),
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

describe('the engine on Android', () => {
  const SLOW_CPU = { 'cpu:balanced': 2, 'cpu:fast': 2 };
  const VERY_SLOW: Step = { factor: 2, chunks: 3 };

  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
  });

  it('loads the model without naming an engine, so only the CPU files are fetched', async () => {
    scriptEngines({});
    await read();
    expect(localReadAloudModel).toHaveBeenCalledTimes(1);
    expect((localReadAloudModel as jest.Mock).mock.calls[0]).toHaveLength(2);
  });

  it('records the speed under the CPU key', async () => {
    scriptEngines({ auto: () => FAST_ENOUGH });
    await read();
    expect(settings().readAloudSpeedByConfig['cpu:balanced']).toBeCloseTo(0.4);
    expect(Object.keys(settings().readAloudSpeedByConfig)).toEqual([
      'cpu:balanced',
    ]);
  });

  it('does not switch to another engine when the CPU is too slow', async () => {
    useSettingsStore.setState({ readAloudSpeedByConfig: { ...SLOW_CPU } });
    scriptEngines({ auto: () => VERY_SLOW });
    await read();
    await read();
    expect(enginesUsed).toEqual(['auto', 'auto']);
    expect(localReadAloudModel).toHaveBeenCalledTimes(1);
    expect(Object.keys(settings().readAloudSpeedByConfig)).not.toContain(
      'gpu:balanced'
    );
    expect(toastTexts()).not.toContain(
      'Trying a different speech engine to make listening faster.'
    );
  });

  it('turns listening off once, with the usual notice, when the CPU is too slow', async () => {
    scriptEngines({ auto: () => VERY_SLOW });
    await read();
    await read();
    expect(currentSpeedVerdict()).toBe('too-slow');
    expect(
      toastTexts().filter((text) => text === READ_ALOUD_TOO_SLOW_NOTICE_MESSAGE)
    ).toHaveLength(1);
  });

  it('reads on the CPU even when an older version stored the GPU as the engine', async () => {
    await AsyncStorage.setItem(
      'app-settings',
      JSON.stringify({
        state: {
          readAloudQuality: 'auto',
          readAloudEngine: 'gpu',
          readAloudFailedEngines: ['cpu'],
          readAloudSpeedByConfig: { 'gpu:balanced': 0.3 },
        },
        version: 0,
      })
    );
    await useSettingsStore.persist.rehydrate();
    scriptEngines({ auto: () => FAST_ENOUGH });
    await read();
    expect(enginesUsed).toEqual(['auto']);
    expect(settings().readAloudSpeedByConfig['cpu:balanced']).toBeCloseTo(0.4);
    expect(currentSpeedVerdict()).toBe('good');
  });

  it('shows the failure once and tries no other engine when the CPU faults', async () => {
    scriptEngines({ auto: () => libraryError('EXECUTION_FAILED') });
    await read();
    expect(enginesUsed).toEqual(['auto']);
    expect(
      toastTexts().filter((text) => text === READ_ALOUD_FAILED_MESSAGE)
    ).toHaveLength(1);
    expect(currentSpeedVerdict()).toBe('unknown');
  });

  it.each([
    ['an invalid argument', () => libraryError('INVALID_ARGUMENT')],
    ['an error of our own', () => new TypeError('x is undefined')],
  ])('shows the failure once for %s', async (_name, makeError) => {
    scriptEngines({ auto: () => makeError() });
    await read();
    expect(enginesUsed).toEqual(['auto']);
    expect(
      toastTexts().filter((text) => text === READ_ALOUD_FAILED_MESSAGE)
    ).toHaveLength(1);
  });

  it('shows nothing when the user stops the reading', async () => {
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
    expect(toastTexts()).toEqual([]);
  });
});
