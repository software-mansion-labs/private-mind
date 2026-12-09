import type { WhisperSpeechToText } from 'react-native-executorch';
import { create } from 'zustand';
import { pauseModelDownloadsWhile } from './modelStore';
import {
  WHISPER_DOWNLOAD_SIZE_BYTES,
  cancelWhisperFetch,
  fetchWhisperFiles,
  isWhisperDownloaded,
  localWhisperModel,
} from '../utils/sttModelFiles';
import {
  ensureStorageFor,
  isOutOfSpaceError,
  shortfallBehind,
  showNotEnoughStorage,
} from '../utils/storageSpace';
import { refuseOnUnsupportedCpu } from '../utils/cpuSupport';
import { createWhisperSpeechToText } from '../utils/gatedExecutorch';

const FILES_PROGRESS_INTERVAL_MS = 250;

export type SpeechToTextModule = WhisperSpeechToText<'en'>;

export interface STTStore {
  module: SpeechToTextModule | null;
  isReady: boolean;
  isLoading: boolean;
  isDownloading: boolean;
  loadProgress: number;
  isFetchingFiles: boolean;
  filesProgress: number;
  streamEnd: Promise<void> | null;
  audioSessionOwner: number;
  isDictating: boolean;
  setDictating: (isDictating: boolean) => void;
  ensureLoaded: () => Promise<void>;
  fetchFiles: () => Promise<boolean>;
  cancelFetchFiles: () => Promise<void>;
  trackStream: (end: Promise<void>) => void;
  discardModule: () => void;
  claimAudioSession: () => number;
}

interface FilesFetch {
  cancelled: boolean;
  fetching: boolean;
  result: Promise<boolean>;
}

export const useSTTStore = create<STTStore>((set, get) => {
  let modelLoadPromise: null | Promise<void> = null;
  let filesFetch: FilesFetch | null = null;

  return {
    module: null,
    isReady: false,
    isLoading: false,
    isDownloading: false,
    loadProgress: 0,
    isFetchingFiles: false,
    filesProgress: 0,
    streamEnd: null,
    audioSessionOwner: 0,
    isDictating: false,
    setDictating: (isDictating) => set({ isDictating }),

    trackStream: (end) => {
      set({ streamEnd: end });
      end.then(() => {
        if (get().streamEnd === end) set({ streamEnd: null });
      });
    },
    discardModule: () => {
      const { module, streamEnd } = get();
      set({
        module: null,
        isReady: false,
        isLoading: false,
        isDownloading: false,
        loadProgress: 0,
      });
      Promise.resolve(streamEnd).then(() => module?.dispose());
    },
    claimAudioSession: () => {
      const claim = get().audioSessionOwner + 1;
      set({ audioSessionOwner: claim });
      return claim;
    },

    ensureLoaded: async () => {
      if (get().isReady) return;

      if (modelLoadPromise) {
        await modelLoadPromise;
        return;
      }

      set({
        isLoading: true,
        loadProgress: 0,
      });

      const loadModule = async () =>
        createWhisperSpeechToText(
          await localWhisperModel((progress) => {
            set({ loadProgress: progress });
          })
        );

      const pendingFetch = filesFetch;
      const whisperOnDisk = refuseOnUnsupportedCpu().then(() =>
        pendingFetch
          ? pendingFetch.result.then(() => isWhisperDownloaded())
          : isWhisperDownloaded()
      );

      return (modelLoadPromise = whisperOnDisk
        .then((downloaded) => {
          if (downloaded) return loadModule();
          ensureStorageFor(WHISPER_DOWNLOAD_SIZE_BYTES);
          set({ isDownloading: true });
          return pauseModelDownloadsWhile(loadModule);
        })
        .then((module) => {
          set({
            module,
            isReady: true,
            isLoading: false,
            isDownloading: false,
            loadProgress: 1,
          });
        })
        .catch((error) => {
          set({
            isReady: false,
            isLoading: false,
            isDownloading: false,
            loadProgress: 0,
          });
          throw error;
        })
        .finally(() => {
          modelLoadPromise = null;
        }));
    },

    fetchFiles: () => {
      const previous = filesFetch;
      if (previous && !previous.cancelled) return previous.result;

      const attempt: FilesFetch = {
        cancelled: false,
        fetching: false,
        result: Promise.resolve(false),
      };
      filesFetch = attempt;
      set({ isFetchingFiles: true, filesProgress: 0 });

      let lastPublishedAt = 0;
      const publishProgress = (progress: number) => {
        if (attempt.cancelled) return;
        const now = Date.now();
        if (now - lastPublishedAt < FILES_PROGRESS_INTERVAL_MS) return;
        lastPublishedAt = now;
        set({ filesProgress: progress });
      };

      const run = async () => {
        if (attempt.cancelled) return false;
        attempt.fetching = true;
        const fetchFiles = async () => {
          if (attempt.cancelled) return false;
          return fetchWhisperFiles(publishProgress);
        };
        const fetched = await isWhisperDownloaded()
          .then((onDisk) =>
            onDisk ? fetchFiles() : pauseModelDownloadsWhile(fetchFiles)
          )
          .catch((error) => {
            if (isOutOfSpaceError(error)) {
              showNotEnoughStorage(
                'Voice dictation',
                shortfallBehind(error, WHISPER_DOWNLOAD_SIZE_BYTES)
              );
            }
            return false;
          })
          .finally(() => {
            attempt.fetching = false;
          });
        if (attempt.cancelled) return false;
        set({ isFetchingFiles: false, filesProgress: fetched ? 1 : 0 });
        return fetched;
      };

      attempt.result = (previous ? previous.result.then(run) : run()).finally(
        () => {
          if (filesFetch === attempt) filesFetch = null;
        }
      );
      return attempt.result;
    },

    cancelFetchFiles: async () => {
      const attempt = filesFetch;
      if (!attempt || attempt.cancelled) return;
      attempt.cancelled = true;
      set({ isFetchingFiles: false, filesProgress: 0 });
      await cancelWhisperFetch(() => attempt.fetching);
    },
  };
});
