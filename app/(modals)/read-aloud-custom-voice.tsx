import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import Toast from 'react-native-toast-message';
import type { ReverbLanguage } from 'react-native-executorch';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../components/GlassScreenHeader';
import PrimaryButton from '../../components/PrimaryButton';
import SecondaryButton from '../../components/SecondaryButton';
import TextAreaField from '../../components/TextAreaField';
import TextFieldInput from '../../components/TextFieldInput';
import { CustomKeyboardAvoidingView } from '../../components/CustomKeyboardAvoidingView';
import { SettingsChoiceRow } from '../../components/settings/SettingsChoiceRow';
import { SettingsSection } from '../../components/settings/SettingsSection';
import { SettingsToggleRow } from '../../components/settings/SettingsToggleRow';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder';
import { useCustomVoiceStore } from '../../store/customVoiceStore';
import { useSettingsStore } from '../../store/settingsStore';
import { clipSeconds } from '../../utils/voiceClip';
import { decodePickedVoiceFile } from '../../utils/decodeVoiceFile';
import { customVoiceTranscriptIssue } from '../../utils/customVoiceFormat';
import { customVoiceKey } from '../../utils/readAloudVoices';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { space } from '../../constants/design-system';
import {
  CUSTOM_VOICE_NAME_MAX_LENGTH,
  CUSTOM_VOICE_SENTENCES,
  MAX_VOICE_CLIP_SECONDS,
  READ_ALOUD_LANGUAGES,
  VOICE_FILE_TYPES,
} from '../../constants/read-aloud';

type ClipOrigin = 'recording' | 'file';

interface Clip {
  samples: Float32Array;
  origin: ClipOrigin;
  label: string;
}

const LANGUAGE_OPTIONS = READ_ALOUD_LANGUAGES.map((language) => ({
  value: language,
  label: language.toUpperCase(),
}));

const DECIMALS = 1;
const PERCENT = 100;

const secondsLabel = (seconds: number) => `${seconds.toFixed(DECIMALS)} s`;

export default function ReadAloudCustomVoiceScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight();
  const { styles } = useThemedStyles(createStyles, headerHeight);

  const [language, setLanguage] = useState<ReverbLanguage>('en');
  const [clip, setClip] = useState<Clip | null>(null);
  const [fileTranscript, setFileTranscript] = useState('');
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [picking, setPicking] = useState(false);

  const phase = useCustomVoiceStore((state) => state.phase);
  const downloadProgress = useCustomVoiceStore(
    (state) => state.downloadProgress
  );
  const createVoice = useCustomVoiceStore((state) => state.create);
  const cancelCreation = useCustomVoiceStore((state) => state.cancel);
  const setReadAloudVoice = useSettingsStore(
    (state) => state.setReadAloudVoice
  );

  const showError = useCallback((message: string) => {
    Toast.show({ type: 'defaultToast', text1: message });
  }, []);

  const handleRecordedClip = useCallback((samples: Float32Array) => {
    setClip({ samples, origin: 'recording', label: 'Recording' });
  }, []);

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

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelCreation();
    };
  }, [cancelCreation]);

  const creating = phase !== 'idle';
  const busy = creating || recording || picking;

  const handleLanguageChange = useCallback(
    (next: ReverbLanguage) => {
      abortRecording();
      setLanguage(next);
      setFileTranscript('');
      setClip((previous) =>
        previous?.origin === 'recording' ? null : previous
      );
    },
    [abortRecording]
  );

  const handleChooseFile = useCallback(async () => {
    setPicking(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: VOICE_FILE_TYPES,
        copyToCacheDirectory: true,
      });
      const asset = picked.canceled ? null : picked.assets[0];
      if (!asset) return;
      const samples = await decodePickedVoiceFile(asset.uri);
      setClip({ samples, origin: 'file', label: asset.name });
    } catch (error) {
      console.warn('Could not use the audio file', error);
      showError(
        error instanceof Error ? error.message : 'Could not read this file.'
      );
    } finally {
      setPicking(false);
    }
  }, [showError]);

  const transcript =
    clip?.origin === 'recording'
      ? CUSTOM_VOICE_SENTENCES[language]
      : fileTranscript.trim();
  const transcriptIssue =
    clip === null ? null : customVoiceTranscriptIssue(transcript);
  const trimmedName = name.trim();
  const canCreate =
    !busy && !!clip && !transcriptIssue && !!trimmedName && consent;

  const handleCreate = useCallback(async () => {
    if (!clip) return;
    const info = await createVoice({
      name: trimmedName,
      language,
      transcript,
      clip: clip.samples,
    });
    if (!info) return;
    setReadAloudVoice(language, customVoiceKey(info.id));
    Toast.show({ type: 'defaultToast', text1: `${info.name} is ready` });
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

  const handleBack = useCallback(() => router.back(), [router]);

  const progressText =
    phase === 'downloading'
      ? `Downloading voice files… ${Math.round(downloadProgress * PERCENT)}%`
      : 'Creating your voice…';

  return (
    <CustomKeyboardAvoidingView
      isModalScreen
      style={styles.keyboardAvoidingView}
    >
      <View style={styles.container}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollViewContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.description}>
            Experimental. Make a voice from a short sample of speech, then pick
            it for that language. The voice stays on this device.
          </Text>
          <SettingsChoiceRow
            label="Language"
            options={LANGUAGE_OPTIONS}
            value={language}
            onValueChange={handleLanguageChange}
            disabled={creating}
          />
          <SettingsSection title="Record">
            <Text style={styles.sentence}>
              {CUSTOM_VOICE_SENTENCES[language]}
            </Text>
            <Text style={styles.hint}>
              {recording
                ? `Recording… ${secondsLabel(recordedSeconds)} of ${MAX_VOICE_CLIP_SECONDS} s`
                : 'Read the sentence above aloud, in a quiet place.'}
            </Text>
            {recording ? (
              <PrimaryButton text="Stop" onPress={stopRecording} />
            ) : (
              <SecondaryButton
                text="Record"
                onPress={startRecording}
                disabled={busy}
              />
            )}
          </SettingsSection>
          <SettingsSection title="Or choose an audio file">
            <SecondaryButton
              text="Choose audio file"
              onPress={handleChooseFile}
              disabled={busy}
            />
            {clip?.origin === 'file' && (
              <>
                <TextAreaField
                  value={fileTranscript}
                  onChangeText={setFileTranscript}
                  placeholder="What is said in the audio"
                  accessibilityLabel="What is said in the audio"
                  errorMessage={transcriptIssue ?? undefined}
                  editable={!creating}
                />
                <Text style={styles.hint}>
                  The text must match what is said in the first{' '}
                  {MAX_VOICE_CLIP_SECONDS} seconds of the file.
                </Text>
              </>
            )}
          </SettingsSection>
          {clip && (
            <Text style={styles.hint}>
              Using {clip.label}, {secondsLabel(clipSeconds(clip.samples))}.
            </Text>
          )}
          <TextFieldInput
            value={name}
            onChangeText={setName}
            placeholder="Name of the voice"
            accessibilityLabel="Name of the voice"
            maxLength={CUSTOM_VOICE_NAME_MAX_LENGTH}
            editable={!creating}
          />
          <SettingsToggleRow
            label="This is my own voice, or I have permission to use it"
            value={consent}
            onValueChange={setConsent}
          />
          {creating && <Text style={styles.hint}>{progressText}</Text>}
          {creating ? (
            <SecondaryButton text="Cancel" onPress={cancelCreation} />
          ) : (
            <PrimaryButton
              text="Create voice"
              onPress={handleCreate}
              disabled={!canCreate}
            />
          )}
        </ScrollView>
      </View>
      <GlassScreenHeader title="Your voice" onBack={handleBack} />
    </CustomKeyboardAvoidingView>
  );
}

const createStyles = (theme: Theme, headerHeight: number) =>
  StyleSheet.create({
    keyboardAvoidingView: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    container: {
      flex: 1,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
    },
    scrollView: {
      flex: 1,
    },
    scrollViewContent: {
      gap: space.four,
      paddingTop: headerHeight + space.six,
      paddingBottom: space.six,
    },
    description: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      lineHeight: lineHeights.sm,
      color: theme.text.defaultTertiary,
    },
    sentence: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
      color: theme.text.primary,
    },
    hint: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.defaultTertiary,
    },
  });
