import Toast from 'react-native-toast-message';
import {
  createReverbTextToSpeech,
  createWhisperSpeechToText,
} from 'react-native-executorch';
import { existingFiles, writtenFiles } from '../__mocks__/expo-file-system';
import {
  useCustomVoiceStore,
  VOICE_NOT_UNDERSTOOD_MESSAGE,
} from '../store/customVoiceStore';
import { pauseModelDownloadsWhile } from '../store/modelStore';
import { useLLMStore } from '../store/llmStore';
import { useReadAloudStore } from '../store/readAloudStore';
import { useSettingsStore } from '../store/settingsStore';
import {
  cancelReadAloudFetch,
  isReadAloudDownloaded,
  localReadAloudModel,
} from '../utils/readAloudModelFiles';
import { isCreatingVoice } from '../utils/voiceCreationLock';
import { loadCustomVoice } from '../utils/customVoices';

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
  return {
    useReadAloudStore: { getState: () => ({ stop }) },
    readAloudBlockedByModel: (state: Record<string, boolean>) =>
      state.isGenerating ||
      state.isProcessingPrompt ||
      state.isBenchmarking ||
      state.isLoading,
  };
});

jest.mock('../utils/readAloudModelFiles', () => ({
  cancelReadAloudFetch: jest.fn(async () => 'landed'),
  isReadAloudDownloaded: jest.fn(async () => true),
  localReadAloudModel: jest.fn(async () => ({ name: 'reverb' })),
  readAloudDownloadBytes: jest.fn(() => 500_000_000),
}));

const mockTranscriberModel = { modelPath: '/d/whisper_small.pte' };
jest.mock('../utils/voiceTranscriberFiles', () => ({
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
    expect(isCreatingVoice()).toBe(false);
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
    expect(isCreatingVoice()).toBe(false);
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
    expect(isCreatingVoice()).toBe(true);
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

describe('checking what was said in a sample', () => {
  const CLIP_SECONDS = 4;
  const clip = new Float32Array(CLIP_SECONDS * 24_000).fill(0.1);
  const mockWhisper = createWhisperSpeechToText as jest.Mock;

  const fakeTranscriber = (text: string) => ({
    transcribe: jest.fn(async () => text),
    transcribeStop: jest.fn(),
    dispose: jest.fn(),
  });

  it('transcribes the clip at 16 kHz in its language and releases Whisper right after', async () => {
    const whisper = fakeTranscriber(' Every morning I open the window. ');
    mockWhisper.mockResolvedValue(whisper);

    const heard = await store().transcribe(clip, 'pl');

    expect(heard).toBe('Every morning I open the window.');
    expect(localReadAloudModel).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Function),
      true
    );
    expect(mockWhisper).toHaveBeenCalledWith(mockTranscriberModel);
    const [audio, options] = whisper.transcribe.mock.calls[0] as unknown as [
      Float32Array,
      unknown,
    ];
    expect(audio).toHaveLength(CLIP_SECONDS * 16_000);
    expect(options).toEqual({ language: 'pl' });
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(store().phase).toBe('idle');
    expect(isCreatingVoice()).toBe(false);
  });

  it('shows the checking phase while Whisper listens', async () => {
    const whisper = fakeTranscriber('');
    let finish!: (text: string) => void;
    whisper.transcribe.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        })
    );
    mockWhisper.mockResolvedValue(whisper);

    const checking = store().transcribe(clip, 'en');
    await flush();
    await flush();
    expect(store().phase).toBe('transcribing');
    finish('Every morning I open the window and listen to the birds.');
    await checking;
  });

  it.each([
    ['nothing', ''],
    ['only a note about silence', '[BLANK_AUDIO]'],
    ['too little for the length of the clip', 'So sad.'],
    ['a loop', 'Thank you. Thank you. Thank you. Thank you. Thank you.'],
  ])('says it could not understand when Whisper hears %s', async (_, text) => {
    const whisper = fakeTranscriber(text);
    mockWhisper.mockResolvedValue(whisper);

    expect(await store().transcribe(clip, 'en')).toBeNull();

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_NOT_UNDERSTOOD_MESSAGE })
    );
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
  });

  it('says it could not understand when Whisper fails, and still releases it', async () => {
    const whisper = fakeTranscriber('');
    whisper.transcribe.mockRejectedValue(new Error('boom'));
    mockWhisper.mockResolvedValue(whisper);
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await store().transcribe(clip, 'en')).toBeNull();

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_NOT_UNDERSTOOD_MESSAGE })
    );
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
  });

  it('stops Whisper when cancelled and stays quiet about it', async () => {
    const whisper = fakeTranscriber('');
    let finish!: (text: string) => void;
    whisper.transcribe.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        })
    );
    whisper.transcribeStop.mockImplementation(() => finish('Every'));
    mockWhisper.mockResolvedValue(whisper);

    const checking = store().transcribe(clip, 'en');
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
    expect(await store().transcribe(clip, 'en')).toBeNull();
    expect(mockWhisper).not.toHaveBeenCalled();
  });
});
