import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import Toast from 'react-native-toast-message';
import type { ReverbLanguage } from 'react-native-executorch';
import { useVoiceRecorder } from './useVoiceRecorder';
import { useCustomVoiceStore } from '../../store/customVoiceStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useReadAloudVoicesLanguageStore } from '../../store/readAloudVoicesLanguageStore';
import { decodePickedVoiceFile } from '../../utils/read-aloud/custom-voice/decodeVoiceFile';
import { whisperLanguageFor } from '../../utils/read-aloud/custom-voice/voiceTranscript';
import {
  CUSTOM_VOICE_FILE_UNREADABLE_MESSAGE,
  CUSTOM_VOICE_RECORDING_LABEL,
  customVoiceDownloadNoteCopy,
  customVoiceReadyToast,
} from '../../constants/copy/custom-voice';
import {
  customVoiceKey,
  readAloudLanguageLabel,
} from '../../utils/read-aloud/readAloudVoices';
import {
  progressTextOf,
  type Clip,
} from '../../utils/read-aloud/custom-voice/customVoiceDraft';
import {
  formatReadAloudSize,
  missingReadAloudBytes,
} from '../../utils/read-aloud/readAloudModelFiles';
import {
  CUSTOM_VOICE_PROMPTS,
  VOICE_FILE_TYPES,
  CUSTOM_VOICE_KEY_PREFIX,
} from '../../constants/read-aloud';

export const useCustomVoiceDraft = () => {
  const router = useRouter();
  const [language, setLanguage] = useState<ReverbLanguage>(
    () => useReadAloudVoicesLanguageStore.getState().language
  );
  const [clip, setClip] = useState<Clip | null>(null);
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [picking, setPicking] = useState(false);
  const languageSheetRef = useRef<BottomSheetModal | null>(null);

  const phase = useCustomVoiceStore((state) => state.phase);
  const downloadProgress = useCustomVoiceStore(
    (state) => state.downloadProgress
  );
  const createVoice = useCustomVoiceStore((state) => state.create);
  const transcribeSample = useCustomVoiceStore(
    (state) => state.transcribeSample
  );
  const cancelCreation = useCustomVoiceStore((state) => state.cancel);
  const setReadAloudVoice = useSettingsStore(
    (state) => state.setReadAloudVoice
  );

  const showError = useCallback((message: string) => {
    Toast.show({ type: 'defaultToast', text1: message });
  }, []);

  const [downloadBytes, setDownloadBytes] = useState(0);
  useEffect(() => {
    let live = true;
    missingReadAloudBytes(CUSTOM_VOICE_KEY_PREFIX, true)
      .then((bytes) => {
        if (live) setDownloadBytes(bytes);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelCreation();
    };
  }, [cancelCreation]);

  const settle = useCallback((sample: Clip, transcript: string | null) => {
    if (!mounted.current) return;
    setClip((current) => {
      if (current?.samples !== sample.samples) return current;
      if (!transcript) return null;
      return { ...sample, transcript };
    });
  }, []);

  const listenTo = useCallback(
    async (sample: Clip, sampleLanguage: ReverbLanguage) => {
      const whisperLanguage = whisperLanguageFor(sampleLanguage);
      if (!whisperLanguage) {
        settle(sample, CUSTOM_VOICE_PROMPTS[sampleLanguage]);
        return;
      }
      settle(sample, await transcribeSample(sample.samples, whisperLanguage));
    },
    [transcribeSample, settle]
  );

  const handleRecordedClip = useCallback(
    (samples: Float32Array) => {
      const sample: Clip = {
        samples,
        origin: 'recording',
        label: CUSTOM_VOICE_RECORDING_LABEL,
        transcript: null,
      };
      setClip(sample);
      listenTo(sample, language);
    },
    [language, listenTo]
  );

  const {
    recording,
    seconds: recordedSeconds,
    start: startRecording,
    stop: stopRecording,
    abort: abortRecording,
  } = useVoiceRecorder({
    onClip: handleRecordedClip,
    onError: showError,
  });

  const [submitting, setSubmitting] = useState(false);
  const creating = phase !== 'idle';
  const busy = creating || recording || picking;

  const openLanguageSheet = useCallback(
    () => languageSheetRef.current?.present(),
    []
  );

  const changeLanguage = useCallback(
    (next: ReverbLanguage) => {
      if (next === language) return;
      abortRecording();
      setLanguage(next);
      if (clip?.origin === 'recording') setClip(null);
      if (clip?.origin === 'file') {
        const pending = { ...clip, transcript: null };
        setClip(pending);
        listenTo(pending, next);
      }
    },
    [abortRecording, clip, language, listenTo]
  );

  const chooseFile = useCallback(async () => {
    setPicking(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: VOICE_FILE_TYPES,
        copyToCacheDirectory: true,
      });
      const asset = picked.canceled ? null : picked.assets[0];
      if (!asset) return;
      const sample: Clip = {
        samples: await decodePickedVoiceFile(asset.uri),
        origin: 'file',
        label: asset.name,
        transcript: null,
      };
      setClip(sample);
      listenTo(sample, language);
    } catch (error) {
      console.warn('Could not use the audio file', error);
      showError(
        error instanceof Error
          ? error.message
          : CUSTOM_VOICE_FILE_UNREADABLE_MESSAGE
      );
    } finally {
      setPicking(false);
    }
  }, [language, listenTo, showError]);

  const toggleRecording = recording ? stopRecording : startRecording;

  const removeSample = useCallback(() => setClip(null), []);

  const prompt = CUSTOM_VOICE_PROMPTS[language];
  const trimmedName = name.trim();
  const canCreate = !busy && !!clip?.transcript && !!trimmedName && consent;

  const createCustomVoice = useCallback(async () => {
    if (!clip?.transcript) return;
    setSubmitting(true);
    let info: Awaited<ReturnType<typeof createVoice>>;
    try {
      info = await createVoice({
        name: trimmedName,
        language,
        transcript: clip.transcript,
        clip: clip.samples,
      });
    } finally {
      if (mounted.current) setSubmitting(false);
    }
    if (!info) return;
    setReadAloudVoice(language, customVoiceKey(info.id));
    useReadAloudVoicesLanguageStore.getState().setLanguage(language);
    Toast.show({
      type: 'defaultToast',
      text1: customVoiceReadyToast(info.name),
    });
    if (mounted.current) router.back();
  }, [clip, createVoice, language, router, setReadAloudVoice, trimmedName]);

  return {
    language,
    clip,
    name,
    setName,
    consent,
    setConsent,
    languageSheetRef,
    creating,
    nameEditable: !submitting,
    busy,
    recording,
    recordedSeconds,
    toggleRecording,
    openLanguageSheet,
    changeLanguage,
    chooseFile,
    removeSample,
    createCustomVoice,
    cancelCreation,
    canCreate,
    progressText: progressTextOf(phase, downloadProgress),
    languageLabel: readAloudLanguageLabel(language),
    downloadNote:
      downloadBytes > 0
        ? customVoiceDownloadNoteCopy(formatReadAloudSize(downloadBytes))
        : null,
    prompt,
  };
};
