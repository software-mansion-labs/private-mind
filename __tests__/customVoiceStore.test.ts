import Toast from 'react-native-toast-message';
import {
  createReverbTextToSpeech,
  createWhisperSpeechToText,
} from 'react-native-executorch';
import { existingFiles, writtenFiles } from '../__mocks__/expo-file-system';
import {
  useCustomVoiceStore,
  VOICE_FILE_UNRELIABLE_MESSAGE,
  VOICE_NOT_UNDERSTOOD_MESSAGE,
  VOICE_READING_INCOMPLETE_MESSAGE,
  VOICE_READING_MISMATCH_MESSAGE,
} from '../store/customVoiceStore';
import { VOICE_FILE_NO_PAUSE_MESSAGE } from '../utils/voiceClip';
import { CUSTOM_VOICE_SENTENCES } from '../constants/read-aloud';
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

const SENTENCE = CUSTOM_VOICE_SENTENCES.en;

describe('checking a reading of the sentence', () => {
  const CLIP_SECONDS = 4;
  const clip = new Float32Array(CLIP_SECONDS * 24_000).fill(0.1);

  it('transcribes the clip at 16 kHz in its language and releases Whisper right after', async () => {
    const whisper = fakeTranscriber(` ${SENTENCE} `);
    mockWhisper.mockResolvedValue(whisper);

    expect(await store().checkReading(clip, 'en', SENTENCE)).toBe(true);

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
    expect(isCreatingVoice()).toBe(false);
  });

  it('accepts a reading with one word Whisper heard wrong', async () => {
    mockWhisper.mockResolvedValue(
      fakeTranscriber(SENTENCE.replace('a cup', 'a mug'))
    );
    expect(await store().checkReading(clip, 'en', SENTENCE)).toBe(true);
  });

  it('judges a reading with the tolerance of its own language', async () => {
    mockWhisper.mockResolvedValue(
      fakeTranscriber(
        'Każdego ranta otwieram w okno i słucham tato, potem robię sobie gorąco kawę.'
      )
    );
    expect(
      await store().checkReading(clip, 'pl', CUSTOM_VOICE_SENTENCES.pl)
    ).toBe(true);
    expect(Toast.show).not.toHaveBeenCalled();
  });

  it.each([
    ['skipped a clause', SENTENCE.replace(' and listen to the birds', '')],
    ['said something before it', `Okay, here goes. ${SENTENCE}`],
    ['said something after it', `${SENTENCE} Done.`],
    [
      'was a different sentence',
      'Last summer we rented a boat and sailed along the quiet coast.',
    ],
  ])('rejects a reading that %s', async (_, heard) => {
    const whisper = fakeTranscriber(heard);
    mockWhisper.mockResolvedValue(whisper);

    expect(await store().checkReading(clip, 'en', SENTENCE)).toBe(false);

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_READING_MISMATCH_MESSAGE })
    );
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
  });

  it('says the recording ended too soon when the last words are missing', async () => {
    const words = SENTENCE.split(' ');
    mockWhisper.mockResolvedValue(
      fakeTranscriber(words.slice(0, -3).join(' '))
    );

    expect(await store().checkReading(clip, 'en', SENTENCE)).toBe(false);

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_READING_INCOMPLETE_MESSAGE })
    );
  });

  it('accepts a whole reading however long the recording runs', async () => {
    const slowClip = new Float32Array(10 * 24_000).fill(0.1);
    mockWhisper.mockResolvedValue(fakeTranscriber('Good morning to you.'));

    expect(
      await store().checkReading(slowClip, 'en', 'Good morning to you.')
    ).toBe(true);
    expect(Toast.show).not.toHaveBeenCalled();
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

    const checking = store().checkReading(clip, 'en', SENTENCE);
    await flush();
    await flush();
    expect(store().phase).toBe('transcribing');
    finish(SENTENCE);
    expect(await checking).toBe(true);
  });

  it.each([
    ['nothing', ''],
    ['only a note about silence', '[BLANK_AUDIO]'],
    ['a loop', 'Thank you. Thank you. Thank you. Thank you. Thank you.'],
  ])('says it could not understand when Whisper hears %s', async (_, text) => {
    const whisper = fakeTranscriber(text);
    mockWhisper.mockResolvedValue(whisper);

    expect(await store().checkReading(clip, 'en', SENTENCE)).toBe(false);

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_NOT_UNDERSTOOD_MESSAGE })
    );
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
  });

  it('says it could not understand when Whisper fails, and still releases it', async () => {
    const whisper = fakeTranscriber();
    whisper.transcribe.mockRejectedValue(new Error('boom'));
    mockWhisper.mockResolvedValue(whisper);
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await store().checkReading(clip, 'en', SENTENCE)).toBe(false);

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_NOT_UNDERSTOOD_MESSAGE })
    );
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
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

    const checking = store().checkReading(clip, 'en', SENTENCE);
    await flush();
    await flush();
    await store().cancel();

    expect(await checking).toBe(false);
    expect(whisper.transcribeStop).toHaveBeenCalledTimes(1);
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
    expect(Toast.show).not.toHaveBeenCalled();
  });

  it('refuses while a chat model is generating', async () => {
    useLLMStore.setState({ isGenerating: true });
    expect(await store().checkReading(clip, 'en', SENTENCE)).toBe(false);
    expect(mockWhisper).not.toHaveBeenCalled();
  });
});

describe('transcribing an audio file', () => {
  const RATE = 24_000;
  const filled = (seconds: number, level: number) =>
    new Float32Array(seconds * RATE).fill(level);
  const clip = Float32Array.from([
    ...filled(0.5, 0),
    ...filled(3, 0.2),
    ...filled(1, 0),
    ...filled(3, 0.2),
    ...filled(0.5, 0),
  ]);
  const WHOLE = 'Good morning, everyone. Today we talk about the weather.';
  const FIRST_HALF = 'Good morning, everyone.';
  const SECOND_HALF = 'Today we talk about the weather.';

  it('transcribes the whole clip and both halves split at a pause, and keeps the whole text', async () => {
    const whisper = fakeTranscriber(WHOLE, FIRST_HALF, SECOND_HALF);
    mockWhisper.mockResolvedValue(whisper);

    expect(await store().transcribeFile(clip, 'en')).toBe(WHOLE);

    expect(whisper.transcribe).toHaveBeenCalledTimes(3);
    const whole = audioOf(whisper, 0);
    const halves = audioOf(whisper, 1).length + audioOf(whisper, 2).length;
    expect(whole).toHaveLength((clip.length * 16_000) / RATE);
    expect(halves).toBeCloseTo(whole.length, -1);
    expect(audioOf(whisper, 1).length).toBeCloseTo(4 * 16_000, -1);
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
    expect(Toast.show).not.toHaveBeenCalled();
  });

  it('rejects a file whose halves do not add up to the whole transcript', async () => {
    const whisper = fakeTranscriber(
      WHOLE,
      FIRST_HALF,
      'So today we talk about the weather.'
    );
    mockWhisper.mockResolvedValue(whisper);

    expect(await store().transcribeFile(clip, 'en')).toBeNull();

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_FILE_UNRELIABLE_MESSAGE })
    );
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
  });

  it('rejects a file with no pause to split at, before loading Whisper', async () => {
    expect(await store().transcribeFile(filled(4, 0.2), 'en')).toBeNull();

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_FILE_NO_PAUSE_MESSAGE })
    );
    expect(mockWhisper).not.toHaveBeenCalled();
  });

  it('says it could not understand when the whole clip is not speech', async () => {
    mockWhisper.mockResolvedValue(
      fakeTranscriber('[BLANK_AUDIO]', '[BLANK_AUDIO]', '[BLANK_AUDIO]')
    );

    expect(await store().transcribeFile(clip, 'en')).toBeNull();

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: VOICE_NOT_UNDERSTOOD_MESSAGE })
    );
  });

  it('stops after the transcription that was cancelled', async () => {
    const whisper = fakeTranscriber();
    let finish!: (text: string) => void;
    whisper.transcribe.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        })
    );
    whisper.transcribeStop.mockImplementation(() => finish('Good'));
    mockWhisper.mockResolvedValue(whisper);

    const transcribing = store().transcribeFile(clip, 'en');
    await flush();
    await flush();
    await store().cancel();

    expect(await transcribing).toBeNull();
    expect(whisper.transcribe).toHaveBeenCalledTimes(1);
    expect(whisper.dispose).toHaveBeenCalledTimes(1);
    expect(Toast.show).not.toHaveBeenCalled();
  });
});
