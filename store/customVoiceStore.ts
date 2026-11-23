import Toast from 'react-native-toast-message';
import {
  createReverbTextToSpeech,
  type ReverbLanguage,
  type ReverbTextToSpeech,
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
  CUSTOM_VOICE_KEY_PREFIX,
  READ_ALOUD_BUSY_MESSAGE,
  READ_ALOUD_PROGRESS_INTERVAL_MS,
} from '../constants/read-aloud';

export type VoiceCreationPhase = 'idle' | 'downloading' | 'encoding';

export const VOICE_CREATION_FAILED_MESSAGE =
  'Could not create the voice. Try again.';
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
  create: (request: VoiceRequest) => Promise<CustomVoiceInfo | null>;
  cancel: () => Promise<void>;
  remove: (id: string) => Promise<void>;
}

interface Attempt {
  cancelled: boolean;
  fetching: boolean;
}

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
      try {
        module?.dispose();
      } catch (error) {
        console.warn('Could not release the voice encoder', error);
      }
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

    create: async (request) => {
      if (current) return null;
      if (readAloudBlockedByModel(useLLMStore.getState())) {
        Toast.show({ type: 'defaultToast', text1: READ_ALOUD_BUSY_MESSAGE });
        return null;
      }

      const attempt: Attempt = { cancelled: false, fetching: false };
      current = attempt;
      setCreatingVoice(true);
      set({ phase: 'encoding', downloadProgress: 0 });
      const unwatch = useLLMStore.subscribe((state) => {
        if (readAloudBlockedByModel(state)) get().cancel();
      });

      try {
        await useReadAloudStore.getState().stop();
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
      } catch (error) {
        if (!attempt.cancelled) failed(error);
        return null;
      } finally {
        unwatch();
        current = null;
        setCreatingVoice(false);
        set({ phase: 'idle', downloadProgress: 0 });
      }
    },

    cancel: async () => {
      const attempt = current;
      if (!attempt || attempt.cancelled) return;
      attempt.cancelled = true;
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
