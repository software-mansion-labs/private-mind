import Toast from 'react-native-toast-message';
import {
  createReverbTextToSpeech,
  createWhisperSpeechToText,
  WHISPER_SAMPLE_RATE_HZ,
  type ReverbLanguage,
  type ReverbTextToSpeech,
  type WhisperLanguage,
  type WhisperSpeechToText,
} from 'react-native-executorch';
import { create } from 'zustand';
import { useLLMStore } from './llmStore';
import { pauseModelDownloadsWhile } from './modelStore';
import { readAloudBlockedByModel, useReadAloudStore } from './readAloudStore';
import { useSettingsStore } from './settingsStore';
import type { CustomVoiceInfo } from '../utils/customVoiceFormat';
import {
  deleteCustomVoice,
  listCustomVoices,
  newCustomVoiceId,
  saveCustomVoice,
} from '../utils/customVoices';
import {
  cancelReadAloudFetch,
  isReadAloudDownloaded,
  localReadAloudModel,
  readAloudDownloadBytes,
} from '../utils/readAloudModelFiles';
import { customVoiceKey } from '../utils/readAloudVoices';
import {
  isOutOfSpaceError,
  shortfallBehind,
  showNotEnoughStorage,
} from '../utils/storageSpace';
import { setCreatingVoice } from '../utils/voiceCreationLock';
import {
  clipSeconds,
  resampleLinear,
  splitAtPause,
  VOICE_FILE_NO_PAUSE_MESSAGE,
} from '../utils/voiceClip';
import {
  heardReading,
  heardSpeech,
  readingVerdict,
  transcribesConsistently,
} from '../utils/voiceTranscript';
import { localVoiceTranscriberModel } from '../utils/voiceTranscriberFiles';
import {
  CUSTOM_VOICE_KEY_PREFIX,
  READ_ALOUD_BUSY_MESSAGE,
  READ_ALOUD_PROGRESS_INTERVAL_MS,
  VOICE_SAMPLE_RATE,
} from '../constants/read-aloud';

export type VoiceCreationPhase =
  'idle' | 'downloading' | 'transcribing' | 'encoding';

export const VOICE_CREATION_FAILED_MESSAGE =
  'Could not create the voice. Try again.';
export const VOICE_NOT_UNDERSTOOD_MESSAGE =
  'Could not understand the recording. Try again in a quiet place.';
export const VOICE_READING_MISMATCH_MESSAGE =
  "That didn't match the sentence. Read it exactly as written and try again.";
export const VOICE_READING_INCOMPLETE_MESSAGE =
  'The recording ends before the last words. Read the whole sentence and try again.';
export const VOICE_FILE_UNRELIABLE_MESSAGE =
  "Couldn't transcribe this file reliably. Try a clearer recording.";
export const VOICE_FILES_LABEL = 'Voice creation';

export interface VoiceRequest {
  name: string;
  language: ReverbLanguage;
  transcript: string;
  clip: Float32Array;
}

export interface CustomVoiceStore {
  voices: CustomVoiceInfo[];
  phase: VoiceCreationPhase;
  downloadProgress: number;
  refresh: () => Promise<void>;
  checkReading: (
    clip: Float32Array,
    language: WhisperLanguage,
    sentence: string
  ) => Promise<boolean>;
  transcribeFile: (
    clip: Float32Array,
    language: WhisperLanguage
  ) => Promise<string | null>;
  create: (request: VoiceRequest) => Promise<CustomVoiceInfo | null>;
  cancel: () => Promise<void>;
  remove: (id: string) => Promise<void>;
}

interface Attempt {
  cancelled: boolean;
  fetching: boolean;
  stopTranscribing: (() => void) | null;
}

const rejectWith = (message: string): null => {
  Toast.show({ type: 'defaultToast', text1: message });
  return null;
};

const release = (module: { dispose: () => void } | null, what: string) => {
  try {
    module?.dispose();
  } catch (error) {
    console.warn(`Could not release the ${what}`, error);
  }
};

export const useCustomVoiceStore = create<CustomVoiceStore>((set, get) => {
  let current: Attempt | null = null;

  const failed = (error: unknown) => {
    console.warn('Creating a voice failed', error);
    if (isOutOfSpaceError(error)) {
      showNotEnoughStorage(
        VOICE_FILES_LABEL,
        shortfallBehind(error, readAloudDownloadBytes(true))
      );
      return;
    }
    Toast.show({
      type: 'defaultToast',
      text1:
        error instanceof Error
          ? `${VOICE_CREATION_FAILED_MESSAGE} ${error.message}`
          : VOICE_CREATION_FAILED_MESSAGE,
    });
  };

  const fetchFiles = async (attempt: Attempt) => {
    if (attempt.cancelled) return null;
    const downloaded = await isReadAloudDownloaded(
      CUSTOM_VOICE_KEY_PREFIX,
      true
    );
    if (attempt.cancelled) return null;
    let lastPublishedAt = 0;
    const publish = (progress: number) => {
      if (attempt.cancelled) return;
      const now = Date.now();
      if (now - lastPublishedAt < READ_ALOUD_PROGRESS_INTERVAL_MS) return;
      lastPublishedAt = now;
      set({ downloadProgress: progress });
    };
    const load = async () => {
      if (attempt.cancelled) return null;
      return localReadAloudModel(CUSTOM_VOICE_KEY_PREFIX, publish, true);
    };
    attempt.fetching = true;
    try {
      if (downloaded) return await load();
      set({ phase: 'downloading', downloadProgress: 0 });
      return await pauseModelDownloadsWhile(load);
    } finally {
      attempt.fetching = false;
    }
  };

  const encode = async (attempt: Attempt, request: VoiceRequest) => {
    const files = await fetchFiles(attempt);
    if (!files || attempt.cancelled) return null;

    set({ phase: 'encoding' });
    let module: ReverbTextToSpeech | null = null;
    try {
      module = await createReverbTextToSpeech(files);
      if (attempt.cancelled) return null;
      return await module.encodeVoice(
        request.clip,
        request.transcript,
        request.language
      );
    } finally {
      release(module, 'voice encoder');
    }
  };

  const listen = async (
    attempt: Attempt,
    clips: Float32Array[],
    language: WhisperLanguage
  ): Promise<string[] | null> => {
    const files = await fetchFiles(attempt);
    if (!files || attempt.cancelled) return null;

    set({ phase: 'transcribing' });
    const model = await localVoiceTranscriberModel();
    if (attempt.cancelled) return null;
    let module: WhisperSpeechToText | null = null;
    try {
      module = await createWhisperSpeechToText(model);
      if (attempt.cancelled) return null;
      attempt.stopTranscribing = module.transcribeStop;
      const heard: string[] = [];
      for (const clip of clips) {
        const audio = resampleLinear(
          clip,
          VOICE_SAMPLE_RATE,
          WHISPER_SAMPLE_RATE_HZ
        );
        heard.push(await module.transcribe(audio, { language }));
        if (attempt.cancelled) return null;
      }
      return heard;
    } catch (error) {
      if (attempt.cancelled) return null;
      console.warn('Checking the recording failed', error);
      return clips.map(() => '');
    } finally {
      attempt.stopTranscribing = null;
      release(module, 'voice checker');
    }
  };

  const exclusively = async <T>(
    startingPhase: VoiceCreationPhase,
    work: (attempt: Attempt) => Promise<T | null>
  ): Promise<T | null> => {
    if (current) return null;
    if (readAloudBlockedByModel(useLLMStore.getState())) {
      Toast.show({ type: 'defaultToast', text1: READ_ALOUD_BUSY_MESSAGE });
      return null;
    }

    const attempt: Attempt = {
      cancelled: false,
      fetching: false,
      stopTranscribing: null,
    };
    current = attempt;
    setCreatingVoice(true);
    set({ phase: startingPhase, downloadProgress: 0 });
    const unwatch = useLLMStore.subscribe((state) => {
      if (readAloudBlockedByModel(state)) get().cancel();
    });

    try {
      await useReadAloudStore.getState().stop();
      return await work(attempt);
    } catch (error) {
      if (!attempt.cancelled) failed(error);
      return null;
    } finally {
      unwatch();
      current = null;
      setCreatingVoice(false);
      set({ phase: 'idle', downloadProgress: 0 });
    }
  };

  return {
    voices: [],
    phase: 'idle',
    downloadProgress: 0,

    refresh: async () => {
      try {
        set({ voices: await listCustomVoices() });
      } catch (error) {
        console.warn('Could not list the saved voices', error);
      }
    },

    checkReading: async (clip, language, sentence) => {
      const accepted = await exclusively('transcribing', async (attempt) => {
        const [raw] = (await listen(attempt, [clip], language)) ?? [];
        if (raw === undefined || attempt.cancelled) return null;
        const heard = heardReading(raw);
        if (heard === null) return rejectWith(VOICE_NOT_UNDERSTOOD_MESSAGE);
        const verdict = readingVerdict(sentence, heard, language);
        if (verdict === 'stops-early') {
          return rejectWith(VOICE_READING_INCOMPLETE_MESSAGE);
        }
        if (verdict === 'differs') {
          return rejectWith(VOICE_READING_MISMATCH_MESSAGE);
        }
        return true;
      });
      return accepted === true;
    },

    transcribeFile: (clip, language) =>
      exclusively('transcribing', async (attempt) => {
        const halves = splitAtPause(clip);
        if (!halves) return rejectWith(VOICE_FILE_NO_PAUSE_MESSAGE);
        const heardAll = await listen(attempt, [clip, ...halves], language);
        if (!heardAll || attempt.cancelled) return null;
        const [whole = '', ...parts] = heardAll;
        const heard = heardSpeech(whole, clipSeconds(clip));
        if (heard === null) return rejectWith(VOICE_NOT_UNDERSTOOD_MESSAGE);
        if (!transcribesConsistently(heard, parts)) {
          return rejectWith(VOICE_FILE_UNRELIABLE_MESSAGE);
        }
        return heard;
      }),

    create: (request) =>
      exclusively('encoding', async (attempt) => {
        const voice = await encode(attempt, request);
        if (!voice || attempt.cancelled) return null;
        const info: CustomVoiceInfo = {
          id: newCustomVoiceId(),
          name: request.name,
          language: request.language,
        };
        await saveCustomVoice(info, voice);
        await get().refresh();
        return info;
      }),

    cancel: async () => {
      const attempt = current;
      if (!attempt || attempt.cancelled) return;
      attempt.cancelled = true;
      attempt.stopTranscribing?.();
      if (attempt.fetching) {
        await cancelReadAloudFetch(
          CUSTOM_VOICE_KEY_PREFIX,
          () => attempt.fetching,
          true
        );
      }
    },

    remove: async (id) => {
      try {
        deleteCustomVoice(id);
        useSettingsStore.getState().forgetReadAloudVoice(customVoiceKey(id));
      } catch (error) {
        console.warn('Could not delete the saved voice', error);
        Toast.show({
          type: 'defaultToast',
          text1: 'Could not delete the voice. Try again.',
        });
      }
      await get().refresh();
    },
  };
});
