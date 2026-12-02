import Toast from 'react-native-toast-message';
import { waitFor } from '@testing-library/react-native';
import { CUSTOM_VOICE_FILES_LABEL } from '../constants/copy/custom-voice';
import {
  createReverbTextToSpeech,
  createWhisperSpeechToText,
} from 'react-native-executorch';
import { existingFiles, writtenFiles } from '../__mocks__/expo-file-system';
import { useCustomVoiceStore } from '../store/customVoiceStore';
import {
  VOICE_NOT_UNDERSTOOD_MESSAGE,
  VOICE_SAMPLE_TOO_SHORT_MESSAGE,
} from '../constants/copy/custom-voice';
import { pauseModelDownloadsWhile } from '../store/modelStore';
import { useLLMStore } from '../store/llmStore';
import { useReadAloudStore } from '../store/readAloudStore';
import { useSettingsStore } from '../store/settingsStore';
import {
  cancelReadAloudFetch,
  isReadAloudDownloaded,
  localReadAloudModel,
  remoteReadAloudBytes,
} from '../utils/read-aloud/readAloudModelFiles';
import { loadCustomVoice } from '../utils/read-aloud/custom-voice/customVoices';
import {
  refuseOnUnsupportedCpu,
  UnsupportedCpuError,
} from '../utils/cpuSupport';
import { UNSUPPORTED_CPU_REFUSAL } from '../constants/cpu-support';

jest.mock('../utils/cpuSupport', () => ({
  ...jest.requireActual('../utils/cpuSupport'),
  refuseOnUnsupportedCpu: jest.fn(async () => undefined),
}));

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

jest.mock('../store/modelStore', () => ({
  pauseModelDownloadsWhile: jest.fn(async (work: () => Promise<unknown>) =>
    work()
  ),
}));

jest.mock('../store/readAloudStore', () => {
  const stop = jest.fn(async () => {});
  const reading = {
    stop,
    creatingVoice: false,
    setCreatingVoice: (creating: boolean) => {
      reading.creatingVoice = creating;
    },
  };
  return {
    useReadAloudStore: {
      getState: () => reading,
      setState: (patch: { creatingVoice: boolean }) =>
        Object.assign(reading, patch),
    },
    readAloudBlockedByModel: (state: Record<string, boolean>) =>
      state.isGenerating ||
      state.isProcessingPrompt ||
      state.isBenchmarking ||
      state.isLoading,
  };
});

jest.mock('../utils/read-aloud/readAloudModelFiles', () => ({
  cancelReadAloudFetch: jest.fn(async () => 'landed'),
  isReadAloudDownloaded: jest.fn(async () => true),
  localReadAloudModel: jest.fn(async () => ({ name: 'reverb' })),
  remoteReadAloudBytes: jest.fn(async () => 500_000_000),
}));

const mockTranscriberModel = { modelPath: '/d/whisper_small.pte' };
jest.mock('../utils/read-aloud/custom-voice/voiceTranscriberFiles', () => ({
  localVoiceTranscriberModel: jest.fn(async () => mockTranscriberModel),
}));

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

const CODES = BigInt64Array.from(
  new Array(16).fill(0).map((_, i) => BigInt(i))
);
const REQUEST = {
  name: 'Mine',
  language: 'en' as const,
  transcript: 'Hello there.',
  clip: new Float32Array(24_000),
};

const voiceResult = (transcript = 'x') => ({
  codes: CODES,
  transcript,
  language: 'en',
  speechFrames: 20,
});

const fakeModule = () => ({
  encodeVoice: jest.fn(async (_clip: Float32Array, transcript: string) => ({
    codes: CODES,
    transcript,
    language: 'en',
    speechFrames: 20,
  })),
  dispose: jest.fn(),
});

const store = () => useCustomVoiceStore.getState();
const mockCreate = createReverbTextToSpeech as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  writtenFiles.clear();
  existingFiles.clear();
  useCustomVoiceStore.setState({ voices: [], phase: 'idle' });
  useReadAloudStore.setState({ creatingVoice: false });
  useSettingsStore.setState({ readAloudVoices: {} });
  useLLMStore.setState({
    isGenerating: false,
    isProcessingPrompt: false,
    isBenchmarking: false,
    isLoading: false,
  });
  (isReadAloudDownloaded as jest.Mock).mockResolvedValue(true);
});

describe('creating a voice', () => {
  it('encodes the clip with the transcript and language, saves it and frees the encoder', async () => {
    const module = fakeModule();
    mockCreate.mockResolvedValue(module);

    const info = await store().create(REQUEST);

    expect(localReadAloudModel).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Function),
      true
    );
    expect(module.encodeVoice).toHaveBeenCalledWith(
      REQUEST.clip,
      'Hello there.',
      'en'
    );
    expect(module.dispose).toHaveBeenCalledTimes(1);
    expect(info).toEqual({
      id: expect.any(String),
      name: 'Mine',
      language: 'en',
    });
    const saved = await loadCustomVoice(info!.id);
    expect(Array.from(saved.codes)).toEqual(Array.from(CODES));
    expect(store().voices).toEqual([info]);
    expect(store().phase).toBe('idle');
    expect(useReadAloudStore.getState().creatingVoice).toBe(false);
  });

  it('stops a reading before it loads the encoder', async () => {
    mockCreate.mockResolvedValue(fakeModule());
    await store().create(REQUEST);
    expect(useReadAloudStore.getState().stop).toHaveBeenCalled();
  });

  it('refuses while a chat model is generating, loading or benchmarking', async () => {
    for (const busy of ['isGenerating', 'isLoading', 'isBenchmarking']) {
      useLLMStore.setState({ [busy]: true } as never);
      expect(await store().create(REQUEST)).toBeNull();
      useLLMStore.setState({ [busy]: false } as never);
    }
    expect(mockCreate).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalled();
  });

  it('disposes the encoder and tells the owner when encoding fails', async () => {
    const module = fakeModule();
    module.encodeVoice.mockRejectedValue(new Error('The audio is too long.'));
    mockCreate.mockResolvedValue(module);
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await store().create(REQUEST)).toBeNull();

    expect(module.dispose).toHaveBeenCalledTimes(1);
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: expect.stringContaining('The audio is too long.'),
      })
    );
    expect(store().voices).toEqual([]);
    expect(useReadAloudStore.getState().creatingVoice).toBe(false);
  });

  it('measures an out-of-space failure against the remote size of the voice files', async () => {
    const module = fakeModule();
    module.encodeVoice.mockRejectedValue(new Error('No space left on device'));
    mockCreate.mockResolvedValue(module);
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await store().create(REQUEST)).toBeNull();

    await waitFor(() =>
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({
          text1: expect.stringContaining(CUSTOM_VOICE_FILES_LABEL),
        })
      )
    );
    expect(remoteReadAloudBytes).toHaveBeenCalledWith(true);
  });

  it('builds no encoder on a CPU the model cannot run on and says why', async () => {
    (refuseOnUnsupportedCpu as jest.Mock).mockRejectedValueOnce(
      new UnsupportedCpuError()
    );
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await store().create(REQUEST)).toBeNull();

    expect(mockCreate).not.toHaveBeenCalled();
    expect(createWhisperSpeechToText).not.toHaveBeenCalled();
    expect(localReadAloudModel).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: UNSUPPORTED_CPU_REFUSAL })
    );
    expect(store().phase).toBe('idle');
    expect(useReadAloudStore.getState().creatingVoice).toBe(false);
  });

  it('blocks a second creation while one runs', async () => {
    const module = fakeModule();
    let release!: () => void;
    module.encodeVoice.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve(voiceResult());
        })
    );
    mockCreate.mockResolvedValue(module);

    const first = store().create(REQUEST);
    await flush();
    await flush();
    expect(useReadAloudStore.getState().creatingVoice).toBe(true);
    expect(await store().create(REQUEST)).toBeNull();

    release();
    await first;
  });

  it('shows download progress and cancels the download', async () => {
    (isReadAloudDownloaded as jest.Mock).mockResolvedValue(false);
    let reportProgress!: (progress: number) => void;
    let failDownload!: (error: Error) => void;
    (localReadAloudModel as jest.Mock).mockImplementationOnce(
      (_voice: string, onProgress: (progress: number) => void) => {
        reportProgress = onProgress;
        return new Promise((_resolve, reject) => {
          failDownload = reject;
        });
      }
    );

    const creating = store().create(REQUEST);
    await flush();
    await flush();
    expect(store().phase).toBe('downloading');
    reportProgress(0.5);
    expect(store().downloadProgress).toBe(0.5);

    await store().cancel();
    expect(cancelReadAloudFetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Function),
      true
    );
    failDownload(new Error('cancelled'));
    expect(await creating).toBeNull();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(Toast.show).not.toHaveBeenCalled();
    expect(store().phase).toBe('idle');
  });

  it('cancels when a chat model starts working', async () => {
    const module = fakeModule();
    let release!: () => void;
    module.encodeVoice.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve(voiceResult());
        })
    );
    mockCreate.mockResolvedValue(module);

    const creating = store().create(REQUEST);
    await flush();
    await flush();
    useLLMStore.setState({ isGenerating: true });
    release();

    expect(await creating).toBeNull();
    expect(store().voices).toEqual([]);
    expect(module.dispose).toHaveBeenCalledTimes(1);
  });
});

describe('removing a voice', () => {
  it('deletes the file and forgets a choice that pointed to it', async () => {
    mockCreate.mockResolvedValue(fakeModule());
    const info = (await store().create(REQUEST))!;
    useSettingsStore.getState().setReadAloudVoice('en', `custom:${info.id}`);

    await store().remove(info.id);

    expect(store().voices).toEqual([]);
    expect(useSettingsStore.getState().readAloudVoices).toEqual({});
    await expect(loadCustomVoice(info.id)).rejects.toThrow('no longer exists');
  });
});

describe('cancelling before the download starts', () => {
  it('does not start the download when cancelled while the files are being looked up', async () => {
    let finishLookup: (downloaded: boolean) => void = () => {};
    (isReadAloudDownloaded as jest.Mock).mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        finishLookup = resolve;
      })
    );
    const created = store().create(REQUEST);
    await flush();
    await store().cancel();
    finishLookup(false);

    expect(await created).toBeNull();
    expect(localReadAloudModel).not.toHaveBeenCalled();
    expect(store().phase).toBe('idle');
  });

  it('does not start the download when cancelled while other downloads are paused', async () => {
    (isReadAloudDownloaded as jest.Mock).mockResolvedValue(false);
    let finishPause: () => void = () => {};
    (pauseModelDownloadsWhile as jest.Mock).mockImplementationOnce(
      async (work: () => Promise<unknown>) => {
        await new Promise<void>((resolve) => {
          finishPause = resolve;
        });
        return work();
      }
    );
    const created = store().create(REQUEST);
    await flush();
    await store().cancel();
    finishPause();

    expect(await created).toBeNull();
    expect(localReadAloudModel).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('does not start the download when cancelled while a reading is being stopped', async () => {
    let finishStop: () => void = () => {};
    (useReadAloudStore.getState().stop as jest.Mock).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishStop = resolve;
      })
    );
    const created = store().create(REQUEST);
    await flush();
    await store().cancel();
    finishStop();

    expect(await created).toBeNull();
    expect(isReadAloudDownloaded).not.toHaveBeenCalled();
    expect(localReadAloudModel).not.toHaveBeenCalled();
  });
});

const mockWhisper = createWhisperSpeechToText as jest.Mock;

const fakeTranscriber = (...texts: string[]) => {
  const heard = [...texts];
  return {
    transcribe: jest.fn(async () => heard.shift() ?? ''),
    transcribeStop: jest.fn(),
    dispose: jest.fn(),
  };
};

const audioOf = (whisper: ReturnType<typeof fakeTranscriber>, call: number) =>
  (whisper.transcribe.mock.calls[call] as unknown as [Float32Array])[0];

const SPOKEN = 'I went to the market this morning and bought some apples.';

describe('transcribing a voice sample', () => {
  const CLIP_SECONDS = 4;
  const clip = new Float32Array(CLIP_SECONDS * 24_000).fill(0.1);

  it('transcribes the clip at 16 kHz in its language, returns what was said and releases Whisper right after', async () => {
    const whisper = fakeTranscriber(` ${SPOKEN} `);
    mockWhisper.mockResolvedValue(whisper);

    expect(await store().transcribeSample(clip, 'en')).toBe(SPOKEN);

    expect(localReadAloudModel).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Function),
      true
    );
    expect(mockWhisper).toHaveBeenCalledWith(mockTranscriberModel);
    expect(whisper.transcribe).toHaveBeenCalledTimes(1);
    expect(audioOf(whisper, 0)).toHaveLength(CLIP_SECONDS * 16_000);
    expect(whisper.transcribe.mock.calls[0]).toContainEqual({ language: 'en' });
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(Toast.show).not.toHaveBeenCalled();
    expect(store().phase).toBe('idle');
    expect(useReadAloudStore.getState().creatingVoice).toBe(false);
  });

  it('takes any words the user chose, in any language', async () => {
    const heard = 'Dzisiaj rano poszedłem na targ i kupiłem jabłka.';
    mockWhisper.mockResolvedValue(fakeTranscriber(heard));
    expect(await store().transcribeSample(clip, 'pl')).toBe(heard);
  });

  it('accepts exactly the minimum number of words', async () => {
    mockWhisper.mockResolvedValue(fakeTranscriber('One two three four five.'));
    expect(await store().transcribeSample(clip, 'en')).toBe(
      'One two three four five.'
    );
  });

  it('asks for more when the sample is too short', async () => {
    const whisper = fakeTranscriber('Hello there, how are');
    mockWhisper.mockResolvedValue(whisper);

    expect(await store().transcribeSample(clip, 'en')).toBeNull();

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_SAMPLE_TOO_SHORT_MESSAGE })
    );
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
  });

  it('shows the checking phase while Whisper listens', async () => {
    const whisper = fakeTranscriber();
    let finish!: (text: string) => void;
    whisper.transcribe.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        })
    );
    mockWhisper.mockResolvedValue(whisper);

    const checking = store().transcribeSample(clip, 'en');
    await flush();
    await flush();
    expect(store().phase).toBe('transcribing');
    finish(SPOKEN);
    expect(await checking).toBe(SPOKEN);
  });

  it.each([
    ['nothing', ''],
    ['only a note about silence', '[BLANK_AUDIO]'],
    ['a loop', 'Thank you. Thank you. Thank you. Thank you. Thank you.'],
  ])('says it could not understand when Whisper hears %s', async (_, text) => {
    const whisper = fakeTranscriber(text);
    mockWhisper.mockResolvedValue(whisper);

    expect(await store().transcribeSample(clip, 'en')).toBeNull();

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_NOT_UNDERSTOOD_MESSAGE })
    );
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
  });

  it('tells the owner why when Whisper fails, instead of blaming the recording, and still releases it', async () => {
    const whisper = fakeTranscriber();
    whisper.transcribe.mockRejectedValue(new Error('Execution failed'));
    mockWhisper.mockResolvedValue(whisper);
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await store().transcribeSample(clip, 'en')).toBeNull();

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: expect.stringContaining('Execution failed'),
      })
    );
    expect(Toast.show).not.toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_NOT_UNDERSTOOD_MESSAGE })
    );
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
  });

  it('reports a Whisper that cannot load for lack of space as a storage problem', async () => {
    mockWhisper.mockRejectedValue(new Error('No space left on device'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await store().transcribeSample(clip, 'en')).toBeNull();

    await waitFor(() =>
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({
          text1: expect.stringContaining(CUSTOM_VOICE_FILES_LABEL),
        })
      )
    );
    expect(Toast.show).not.toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_NOT_UNDERSTOOD_MESSAGE })
    );
  });

  it('stops Whisper when cancelled and stays quiet about it', async () => {
    const whisper = fakeTranscriber();
    let finish!: (text: string) => void;
    whisper.transcribe.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        })
    );
    whisper.transcribeStop.mockImplementation(() => finish('Every'));
    mockWhisper.mockResolvedValue(whisper);

    const checking = store().transcribeSample(clip, 'en');
    await flush();
    await flush();
    await store().cancel();

    expect(await checking).toBeNull();
    expect(whisper.transcribeStop).toHaveBeenCalledTimes(1);
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
    expect(Toast.show).not.toHaveBeenCalled();
  });

  it('refuses while a chat model is generating', async () => {
    useLLMStore.setState({ isGenerating: true });
    expect(await store().transcribeSample(clip, 'en')).toBeNull();
    expect(mockWhisper).not.toHaveBeenCalled();
  });
});
