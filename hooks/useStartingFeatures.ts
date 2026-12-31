import { useEffect, useRef, useState } from 'react';
import { OPSQLiteVectorStore } from '@react-native-rag/op-sqlite';
import { useVectorStore } from '../context/VectorStoreContext';
import { useEmbeddingModelStore } from '../store/embeddingModelStore';
import { useLLMStore } from '../store/llmStore';
import { useSTTStore } from '../store/sttStore';
import { useReadAloudStore } from '../store/readAloudStore';
import { useSettingsStore } from '../store/settingsStore';
import { useReadAloudVoicesLanguageStore } from '../store/readAloudVoicesLanguageStore';
import { showNotEnoughStorage } from '../utils/storageSpace';
import { LFM_2_5_EMBEDDING_DOWNLOAD_SIZE_BYTES } from '../constants/embedding-model';
import {
  isWhisperDownloaded,
  whisperDownloadSizeBytes,
} from '../utils/sttModelFiles';
import {
  resolveDictationLanguage,
  sttModelKindFor,
} from '../utils/dictationLanguage';
import {
  isReadAloudModelDownloaded,
  readAloudDownloadBytes,
} from '../utils/read-aloud/readAloudModelFiles';
import { chosenVoiceKey } from '../utils/read-aloud/readAloudVoices';
import { useReadAloudSupported } from './read-aloud/useReadAloudSupported';
import {
  READ_ALOUD_STARTING_FEATURE_DESCRIPTION,
  READ_ALOUD_STARTING_FEATURE_NAME,
} from '../constants/copy/read-aloud';

const BYTES_PER_GB = 1_000_000_000;
const STORE_READY_TIMEOUT_MS = 15_000;
const STORE_POLL_MS = 100;

export type StartingFeatureKey = 'documents' | 'dictation' | 'readAloud';

export type StartingFeatureStatus = 'available' | 'downloading' | 'downloaded';

export interface StartingFeature {
  key: StartingFeatureKey;
  name: string;
  description: string;
  sizeGb: number;
  status: StartingFeatureStatus;
  progress: number;
}

export const STARTING_FEATURE_KEYS: StartingFeatureKey[] = [
  'documents',
  'dictation',
  'readAloud',
];

const fileFeatureStatus = (
  onDisk: boolean,
  downloading: boolean
): StartingFeatureStatus => {
  if (onDisk) return 'downloaded';
  if (downloading) return 'downloading';
  return 'available';
};

const waitForVectorStore = async (
  current: () => OPSQLiteVectorStore | null
) => {
  const deadline = Date.now() + STORE_READY_TIMEOUT_MS;
  while (!current() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, STORE_POLL_MS));
  }
  return current();
};

export const useStartingFeatures = () => {
  const { vectorStore, embeddings } = useVectorStore();
  const vectorStoreRef = useRef(vectorStore);
  vectorStoreRef.current = vectorStore;
  const embeddingsRef = useRef(embeddings);
  embeddingsRef.current = embeddings;

  const embeddingStatus = useEmbeddingModelStore((state) => state.status);
  const embeddingProgress = useEmbeddingModelStore((state) => state.progress);
  const dictationLanguage = useSettingsStore(
    (state) => state.dictationLanguage
  );
  const speechKind = sttModelKindFor(
    resolveDictationLanguage(dictationLanguage)
  );
  const speechReady = useSTTStore(
    (state) => state.isReady && state.moduleKind === speechKind
  );
  const fetchingSpeech = useSTTStore(
    (state) => state.isFetchingFiles && state.fetchingKind === speechKind
  );
  const speechProgress = useSTTStore((state) => state.filesProgress);
  const [speechOnDisk, setSpeechOnDisk] = useState(false);
  const [speechChecked, setSpeechChecked] = useState(false);
  const voiceChoices = useSettingsStore((state) => state.readAloudVoices);
  const readAloudLanguage = useReadAloudVoicesLanguageStore(
    (state) => state.language
  );
  const readAloudVoice = chosenVoiceKey(readAloudLanguage, voiceChoices);
  const voiceDownload = useReadAloudStore((state) => state.voiceDownload);
  const readAloudSupported = useReadAloudSupported();
  const [voiceOnDisk, setVoiceOnDisk] = useState(false);
  const [voiceChecked, setVoiceChecked] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let mounted = true;
    setSpeechOnDisk(false);
    isWhisperDownloaded(speechKind).then((downloaded) => {
      if (!mounted) return;
      if (downloaded) setSpeechOnDisk(true);
      setSpeechChecked(true);
    });
    return () => {
      mounted = false;
    };
  }, [speechKind]);

  useEffect(() => {
    let mounted = true;
    isReadAloudModelDownloaded().then((downloaded) => {
      if (!mounted) return;
      setVoiceOnDisk(downloaded);
      setVoiceChecked(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const speechDownloaded = speechReady || speechOnDisk;

  const allFeatures: StartingFeature[] = [
    {
      key: 'documents',
      name: 'Documents & web search',
      description: 'Chat with files, search the web',
      sizeGb: LFM_2_5_EMBEDDING_DOWNLOAD_SIZE_BYTES / BYTES_PER_GB,
      status:
        embeddingStatus === 'ready'
          ? 'downloaded'
          : embeddingStatus === 'downloading'
            ? 'downloading'
            : 'available',
      progress: embeddingStatus === 'ready' ? 1 : embeddingProgress,
    },
    {
      key: 'dictation',
      name: 'Voice dictation',
      description: 'Speak instead of typing',
      sizeGb: whisperDownloadSizeBytes(speechKind) / BYTES_PER_GB,
      status: speechDownloaded
        ? 'downloaded'
        : fetchingSpeech
          ? 'downloading'
          : 'available',
      progress: speechDownloaded ? 1 : speechProgress,
    },
    {
      key: 'readAloud',
      name: READ_ALOUD_STARTING_FEATURE_NAME,
      description: READ_ALOUD_STARTING_FEATURE_DESCRIPTION,
      sizeGb: readAloudDownloadBytes() / BYTES_PER_GB,
      status: fileFeatureStatus(voiceOnDisk, voiceDownload !== null),
      progress: voiceOnDisk ? 1 : (voiceDownload?.progress ?? 0),
    },
  ];

  const features = allFeatures.filter(
    (feature) => feature.key !== 'readAloud' || readAloudSupported
  );

  const downloadDocuments = async () => {
    const store = await waitForVectorStore(() => vectorStoreRef.current);
    if (!store) return false;
    const ready = await useEmbeddingModelStore
      .getState()
      .ensureReady(store, (load) =>
        useLLMStore.getState().runWithModelOffloaded(
          async () => {
            try {
              await load();
            } finally {
              await embeddingsRef.current?.unload();
            }
          },
          { restore: false }
        )
      );
    const storageFailure = useEmbeddingModelStore.getState().failedForStorage;
    if (!ready && storageFailure) {
      showNotEnoughStorage('Documents & web search', storageFailure.shortfall);
    }
    return ready;
  };

  const downloadDictation = async () => {
    const fetched = await useSTTStore.getState().fetchFiles(speechKind);
    if (fetched) setSpeechOnDisk(true);
    return fetched;
  };

  const downloadReadAloud = async () => {
    const fetched = await useReadAloudStore
      .getState()
      .downloadVoice(readAloudVoice);
    if (fetched) setVoiceOnDisk(true);
    return fetched;
  };

  const downloads: Record<StartingFeatureKey, () => Promise<boolean>> = {
    documents: downloadDocuments,
    dictation: downloadDictation,
    readAloud: downloadReadAloud,
  };

  const cancellations: Record<StartingFeatureKey, () => Promise<void>> = {
    documents: () => useEmbeddingModelStore.getState().cancelDownload(),
    dictation: () => useSTTStore.getState().cancelFetchFiles(),
    readAloud: () => useReadAloudStore.getState().cancelVoiceDownload(),
  };

  const download = (key: StartingFeatureKey) => downloads[key]();

  const cancel = (key: StartingFeatureKey) => cancellations[key]();

  const settled =
    embeddingStatus !== 'unknown' && speechChecked && voiceChecked;

  useEffect(() => {
    if (settled) setChecked(true);
  }, [settled]);

  return { features, checked, download, cancel };
};
