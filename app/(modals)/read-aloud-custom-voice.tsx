import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import {
  BottomSheetModalProvider,
  type BottomSheetModal,
} from '@gorhom/bottom-sheet';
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
import ReadAloudLanguageSheet from '../../components/bottomSheets/ReadAloudLanguageSheet';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { SettingsSection } from '../../components/settings/SettingsSection';
import { SettingsToggleRow } from '../../components/settings/SettingsToggleRow';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder';
import { useCustomVoiceStore } from '../../store/customVoiceStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useReadAloudVoicesLanguageStore } from '../../store/readAloudVoicesLanguageStore';
import { clipSeconds } from '../../utils/voiceClip';
import { decodePickedVoiceFile } from '../../utils/decodeVoiceFile';
import { customVoiceTranscriptIssue } from '../../utils/customVoiceFormat';
import {
  customVoiceKey,
  readAloudLanguageLabel,
} from '../../utils/readAloudVoices';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { DIMMED_OPACITY, pressedOpacity } from '../../styles/pressable';
import { radius, space, stroke } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import {
  CUSTOM_VOICE_NAME_MAX_LENGTH,
  CUSTOM_VOICE_SENTENCES,
  MAX_VOICE_CLIP_SECONDS,
  VOICE_FILE_TYPES,
} from '../../constants/read-aloud';
import SoundwaveIcon from '../../assets/icons/soundwave.svg';
import StopIcon from '../../assets/icons/pause_icon.svg';
import UploadIcon from '../../assets/icons/upload.svg';
import CloseIcon from '../../assets/icons/close.svg';

type ClipOrigin = 'recording' | 'file';

interface Clip {
  samples: Float32Array;
  origin: ClipOrigin;
  label: string;
}

const RECORD_BUTTON_SIZE = 56;
const RECORD_GLYPH_SIZE = 24;
const STOP_GLYPH_SIZE = 18;
const ROW_ICON_SIZE = 20;
const REMOVE_ICON_SIZE = 14;
const REMOVE_HIT_SLOP = 12;
const SECONDS_PER_MINUTE = 60;
const CLOCK_SECONDS_DIGITS = 2;
const PERCENT = 100;

const clockLabel = (seconds: number) => {
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / SECONDS_PER_MINUTE);
  const rest = String(whole % SECONDS_PER_MINUTE).padStart(
    CLOCK_SECONDS_DIGITS,
    '0'
  );
  return `${minutes}:${rest}`;
};

const sampleSummary = (clip: Clip) =>
  `${clip.label} · ${Math.round(clipSeconds(clip.samples))} s`;

export default function ReadAloudCustomVoiceScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight();
  const { styles } = useThemedStyles(createStyles, headerHeight);

  const [language, setLanguage] = useState<ReverbLanguage>(
    () => useReadAloudVoicesLanguageStore.getState().language
  );
  const [clip, setClip] = useState<Clip | null>(null);
  const [fileTranscript, setFileTranscript] = useState('');
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [picking, setPicking] = useState(false);
  const languageSheetRef = useRef<BottomSheetModal | null>(null);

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

  const handleOpenLanguage = useCallback(
    () => languageSheetRef.current?.present(),
    []
  );

  const handleLanguageChange = useCallback(
    (next: ReverbLanguage) => {
      if (next === language) return;
      abortRecording();
      setLanguage(next);
      setFileTranscript('');
      setClip((previous) =>
        previous?.origin === 'recording' ? null : previous
      );
    },
    [abortRecording, language]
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

  const handleRecordPress = recording ? stopRecording : startRecording;

  const handleRemoveSample = useCallback(() => {
    setClip(null);
    setFileTranscript('');
  }, []);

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
    useReadAloudVoicesLanguageStore.getState().setLanguage(language);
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
  const languageLabel = readAloudLanguageLabel(language);
  const recordDisabled = !recording && busy;
  const recorderTitle = recording
    ? `${clockLabel(recordedSeconds)} / ${clockLabel(MAX_VOICE_CLIP_SECONDS)}`
    : 'Tap to record';
  const recorderHint = recording
    ? 'Tap to stop when you finish.'
    : 'Read the sentence aloud, in a quiet place.';
  const recordValue = recording
    ? {
        text: `${Math.floor(recordedSeconds)} of ${MAX_VOICE_CLIP_SECONDS} seconds`,
      }
    : undefined;

  const renderRecorder = () => (
    <>
      <View style={styles.card}>
        <View style={styles.quote}>
          <Text
            style={styles.sentence}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {CUSTOM_VOICE_SENTENCES[language]}
          </Text>
        </View>
        <View style={styles.recorder}>
          <Pressable
            onPress={handleRecordPress}
            disabled={recordDisabled}
            accessibilityRole="button"
            accessibilityLabel={recording ? 'Stop recording' : 'Record'}
            accessibilityHint={recorderHint}
            accessibilityValue={recordValue}
            accessibilityState={{ disabled: recordDisabled }}
            testID="custom-voice-record"
            style={({ pressed }) => [
              styles.recordButton,
              recording && styles.recordButtonActive,
              recordDisabled && styles.dimmed,
              pressed && pressedOpacity,
            ]}
          >
            {recording ? (
              <StopIcon
                width={STOP_GLYPH_SIZE}
                height={STOP_GLYPH_SIZE}
                style={styles.recordGlyph}
              />
            ) : (
              <SoundwaveIcon
                width={RECORD_GLYPH_SIZE}
                height={RECORD_GLYPH_SIZE}
                style={styles.recordGlyph}
              />
            )}
          </Pressable>
          <View
            style={styles.recorderTexts}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Text
              style={styles.recorderTitle}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              {recorderTitle}
            </Text>
            <Text
              style={styles.hint}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              {recorderHint}
            </Text>
          </View>
        </View>
      </View>
      <SettingsRow
        label="Use an audio file instead"
        icon={
          <UploadIcon
            width={ROW_ICON_SIZE}
            height={ROW_ICON_SIZE}
            style={styles.rowIcon}
          />
        }
        onPress={handleChooseFile}
        disabled={busy}
      />
    </>
  );

  const renderSample = (sample: Clip) => {
    const summary = sampleSummary(sample);
    return (
      <>
        <View style={styles.sampleRow}>
          <View
            style={styles.sampleInfo}
            accessible
            accessibilityLabel={`Sample: ${summary}`}
          >
            <SoundwaveIcon
              width={ROW_ICON_SIZE}
              height={ROW_ICON_SIZE}
              style={styles.rowIcon}
            />
            <Text
              style={styles.sampleLabel}
              numberOfLines={1}
              ellipsizeMode="middle"
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              {summary}
            </Text>
          </View>
          <Pressable
            onPress={handleRemoveSample}
            disabled={busy}
            hitSlop={REMOVE_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel="Remove sample"
            accessibilityHint="Record again or choose another file"
            accessibilityState={{ disabled: busy }}
            style={({ pressed }) => [
              styles.removeButton,
              busy && styles.dimmed,
              pressed && pressedOpacity,
            ]}
          >
            <CloseIcon
              width={REMOVE_ICON_SIZE}
              height={REMOVE_ICON_SIZE}
              style={styles.removeIcon}
            />
          </Pressable>
        </View>
        {sample.origin === 'file' && (
          <>
            <TextAreaField
              value={fileTranscript}
              onChangeText={setFileTranscript}
              placeholder="What is said in the audio"
              accessibilityLabel="What is said in the audio"
              errorMessage={transcriptIssue ?? undefined}
              editable={!creating}
            />
            <Text
              style={[styles.hint, styles.inset]}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              Type what is said in its first {MAX_VOICE_CLIP_SECONDS} seconds.
            </Text>
          </>
        )}
      </>
    );
  };

  return (
    <BottomSheetModalProvider>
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
            <SettingsSection title="Name">
              <TextFieldInput
                value={name}
                onChangeText={setName}
                placeholder="Name of the voice"
                accessibilityLabel="Name of the voice"
                maxLength={CUSTOM_VOICE_NAME_MAX_LENGTH}
                editable={!creating}
              />
            </SettingsSection>
            <SettingsSection title="Language">
              <SettingsRow
                label={languageLabel}
                detail="Change"
                accessibilityLabel={`Language: ${languageLabel}`}
                onPress={handleOpenLanguage}
                disabled={creating}
              />
            </SettingsSection>
            <SettingsSection title="Sample">
              {clip ? renderSample(clip) : renderRecorder()}
            </SettingsSection>
            <View style={styles.consent}>
              <SettingsSection title="Consent">
                <SettingsToggleRow
                  label="I may use this voice"
                  description="It is my own voice, or I have permission to use it."
                  value={consent}
                  onValueChange={setConsent}
                />
              </SettingsSection>
              <Text
                style={[styles.hint, styles.inset]}
                maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
              >
                Experimental. The voice stays on this device.
              </Text>
            </View>
            {creating ? (
              <View style={styles.progress}>
                <Text
                  style={styles.progressText}
                  accessibilityLiveRegion="polite"
                  maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
                >
                  {progressText}
                </Text>
                <SecondaryButton text="Cancel" onPress={cancelCreation} />
              </View>
            ) : (
              <PrimaryButton
                text="Create voice"
                onPress={handleCreate}
                disabled={!canCreate}
              />
            )}
          </ScrollView>
        </View>
        <GlassScreenHeader title="Create a voice" onBack={handleBack} />
        <ReadAloudLanguageSheet
          bottomSheetModalRef={languageSheetRef}
          language={language}
          onSelect={handleLanguageChange}
        />
      </CustomKeyboardAvoidingView>
    </BottomSheetModalProvider>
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
      gap: space.six,
      paddingTop: headerHeight + space.six,
      paddingBottom: space.six,
    },
    card: {
      padding: space.four,
      gap: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.softTertiary,
    },
    quote: {
      paddingLeft: space.three,
      borderLeftWidth: stroke.strong,
      borderLeftColor: theme.text.accent,
    },
    sentence: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
      color: theme.text.primary,
    },
    recorder: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.four,
    },
    recordButton: {
      width: RECORD_BUTTON_SIZE,
      height: RECORD_BUTTON_SIZE,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.main,
    },
    recordButtonActive: {
      backgroundColor: theme.bg.errorPrimary,
    },
    recordGlyph: {
      color: theme.text.onBrand,
    },
    recorderTexts: {
      flex: 1,
      gap: space.half,
    },
    recorderTitle: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
      fontVariant: ['tabular-nums'],
      color: theme.text.primary,
    },
    dimmed: {
      opacity: DIMMED_OPACITY,
    },
    rowIcon: {
      color: theme.text.primary,
    },
    sampleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.softTertiary,
    },
    sampleInfo: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
    },
    sampleLabel: {
      flex: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    removeButton: {
      padding: space.one,
    },
    removeIcon: {
      color: theme.text.defaultTertiary,
    },
    consent: {
      gap: space.two,
    },
    inset: {
      paddingHorizontal: space.three,
    },
    hint: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.defaultTertiary,
    },
    progress: {
      gap: space.three,
    },
    progressText: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      lineHeight: lineHeights.sm,
      textAlign: 'center',
      color: theme.text.defaultSecondary,
    },
  });
