import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import Toast from 'react-native-toast-message';
import type { ReverbLanguage } from 'react-native-executorch';
import { useVoiceRecorder } from './useVoiceRecorder';
import { useCustomVoiceStore } from '../store/customVoiceStore';
import { useSettingsStore } from '../store/settingsStore';
import { useReadAloudVoicesLanguageStore } from '../store/readAloudVoicesLanguageStore';
import { decodePickedVoiceFile } from '../utils/decodeVoiceFile';
import { whisperLanguageFor } from '../utils/voiceTranscript';
import {
  CUSTOM_VOICE_FILE_UNREADABLE_MESSAGE,
  CUSTOM_VOICE_RECORDING_LABEL,
  customVoiceReadyToast,
} from '../constants/copy/custom-voice';
import {
  customVoiceKey,
  readAloudLanguageLabel,
} from '../utils/readAloudVoices';
import { progressTextOf, type Clip } from '../utils/customVoiceDraft';
import {
  CUSTOM_VOICE_SENTENCES,
  VOICE_FILE_TYPES,
} from '../constants/read-aloud';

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
  const checkReading = useCustomVoiceStore((state) => state.checkReading);
  const cancelCreation = useCustomVoiceStore((state) => state.cancel);
  const setReadAloudVoice = useSettingsStore(
    (state) => state.setReadAloudVoice
  );

  const showError = useCallback((message: string) => {
    Toast.show({ type: 'defaultToast', text1: message });
  }, []);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelCreation();
    };
  }, [cancelCreation]);

  const settle = useCallback((sample: Clip, accepted: boolean) => {
    if (!mounted.current) return;
    setClip((current) => {
      if (current?.samples !== sample.samples) return current;
      if (!accepted) return null;
      return { ...sample, checked: true };
    });
  }, []);

  const listenTo = useCallback(
    async (sample: Clip, sampleLanguage: ReverbLanguage) => {
      const whisperLanguage = whisperLanguageFor(sampleLanguage);
      if (!whisperLanguage) {
        settle(sample, true);
        return;
      }
      const accepted = await checkReading(
        sample.samples,
        whisperLanguage,
        CUSTOM_VOICE_SENTENCES[sampleLanguage]
      );
      settle(sample, accepted);
    },
    [checkReading, settle]
  );

  const handleRecordedClip = useCallback(
    (samples: Float32Array) => {
      const sample: Clip = {
        samples,
        origin: 'recording',
        label: CUSTOM_VOICE_RECORDING_LABEL,
        checked: false,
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
        const unchecked = { ...clip, checked: false };
        setClip(unchecked);
        listenTo(unchecked, next);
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
        checked: false,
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

  const transcript = CUSTOM_VOICE_SENTENCES[language];
  const trimmedName = name.trim();
  const canCreate = !busy && !!clip?.checked && !!trimmedName && consent;

  const createCustomVoice = useCallback(async () => {
    if (!clip) return;
    const info = await createVoice({
      name: trimmedName,
      language,
      transcript,
      clip: clip.samples,
    });
    if (!info) return;
    setReadAloudVoice(language, customVoiceKey(info.id));
    useReadAloudVoicesLanguageStore.getState().setLanguage(language);
    Toast.show({
      type: 'defaultToast',
      text1: customVoiceReadyToast(info.name),
    });
    if (mounted.current) router.back();
  }, [
    clip,
    createVoice,
    language,
    router,
    setReadAloudVoice,
    transcript,
    trimmedName,
  ]);

  return {
    language,
    clip,
    name,
    setName,
    consent,
    setConsent,
    languageSheetRef,
    creating,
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
    sentence: transcript,
  };
};
