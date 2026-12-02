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
import {
  isUnsupportedCpuError,
  refuseOnUnsupportedCpu,
} from '../utils/cpuSupport';
import { UNSUPPORTED_CPU_REFUSAL } from '../constants/cpu-support';
import type { CustomVoiceInfo } from '../utils/read-aloud/custom-voice/customVoiceFormat';
import {
  deleteCustomVoice,
  listCustomVoices,
  newCustomVoiceId,
  saveCustomVoice,
} from '../utils/read-aloud/custom-voice/customVoices';
import {
  cancelReadAloudFetch,
  isReadAloudDownloaded,
  localReadAloudModel,
  remoteReadAloudBytes,
} from '../utils/read-aloud/readAloudModelFiles';
import { customVoiceKey } from '../utils/read-aloud/readAloudVoices';
import {
  isOutOfSpaceError,
  shortfallBehind,
  showNotEnoughStorage,
} from '../utils/storageSpace';
import { resampleLinear } from '../utils/read-aloud/custom-voice/voiceClip';
import {
  comparableWords,
  heardReading,
} from '../utils/read-aloud/custom-voice/voiceTranscript';
import { localVoiceTranscriberModel } from '../utils/read-aloud/custom-voice/voiceTranscriberFiles';
import {
  CUSTOM_VOICE_KEY_PREFIX,
  CUSTOM_VOICE_MIN_TRANSCRIPT_WORDS,
  READ_ALOUD_PROGRESS_INTERVAL_MS,
  VOICE_SAMPLE_RATE,
} from '../constants/read-aloud';
import { READ_ALOUD_BUSY_MESSAGE } from '../constants/copy/read-aloud';
import {
  CUSTOM_VOICE_DELETE_FAILED_TOAST,
  CUSTOM_VOICE_FILES_LABEL,
  VOICE_CREATION_FAILED_MESSAGE,
  VOICE_NOT_UNDERSTOOD_MESSAGE,
  VOICE_SAMPLE_TOO_SHORT_MESSAGE,
} from '../constants/copy/custom-voice';

export type VoiceCreationPhase =
  'idle' | 'downloading' | 'transcribing' | 'encoding';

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
  transcribeSample: (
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

  const reportOutOfSpace = async (error: unknown) =>
    showNotEnoughStorage(
      CUSTOM_VOICE_FILES_LABEL,
      shortfallBehind(error, await remoteReadAloudBytes(true))
    );

  const failed = (error: unknown) => {
    console.warn('Creating a voice failed', error);
    if (isUnsupportedCpuError(error)) {
      Toast.show({ type: 'defaultToast', text1: UNSUPPORTED_CPU_REFUSAL });
      return;
    }
    if (isOutOfSpaceError(error)) {
      reportOutOfSpace(error);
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
    await refuseOnUnsupportedCpu();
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
    clip: Float32Array,
    language: WhisperLanguage
  ): Promise<string | null> => {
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
      const audio = resampleLinear(
        clip,
        VOICE_SAMPLE_RATE,
        WHISPER_SAMPLE_RATE_HZ
      );
      const heard = await module.transcribe(audio, { language });
      return attempt.cancelled ? null : heard;
    } catch (error) {
      if (attempt.cancelled) return null;
      console.warn('Checking the recording failed', error);
      return '';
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
    useReadAloudStore.getState().setCreatingVoice(true);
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
      useReadAloudStore.getState().setCreatingVoice(false);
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

    transcribeSample: async (clip, language) => {
      const transcript = await exclusively('transcribing', async (attempt) => {
        const raw = await listen(attempt, clip, language);
        if (raw === null || attempt.cancelled) return null;
        const heard = heardReading(raw);
        if (heard === null) return rejectWith(VOICE_NOT_UNDERSTOOD_MESSAGE);
        if (comparableWords(heard).length < CUSTOM_VOICE_MIN_TRANSCRIPT_WORDS) {
          return rejectWith(VOICE_SAMPLE_TOO_SHORT_MESSAGE);
        }
        return heard.trim();
      });
      return transcript ?? null;
    },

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
          text1: CUSTOM_VOICE_DELETE_FAILED_TOAST,
        });
      }
      await get().refresh();
    },
  };
});
