import React, { useCallback, useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import {
  BottomSheetModalProvider,
  type BottomSheetModal,
} from '@gorhom/bottom-sheet';
import Toast from 'react-native-toast-message';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../components/GlassScreenHeader';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { SettingsSection } from '../../components/settings/SettingsSection';
import { SettingsToggleRow } from '../../components/settings/SettingsToggleRow';
import TrashIcon from '../../assets/icons/trash.svg';
import { ReadAloudVoiceCarousel } from '../../components/settings/ReadAloudVoiceCarousel';
import ReadAloudLanguageSheet from '../../components/bottomSheets/ReadAloudLanguageSheet';
import OptionListSheet from '../../components/bottomSheets/OptionListSheet';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useReadAloudDiskUsage } from '../../hooks/useReadAloudDiskUsage';
import { useConfirm } from '../../hooks/useConfirm';
import { useCustomVoiceStore } from '../../store/customVoiceStore';
import { useReadAloudStore } from '../../store/readAloudStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useReadAloudVoicesLanguageStore } from '../../store/readAloudVoicesLanguageStore';
import type { CustomVoiceInfo } from '../../utils/customVoiceFormat';
import { readAloudLanguageLabel } from '../../utils/readAloudVoices';
import type { ReverbLanguage } from 'react-native-executorch';
import {
  READ_ALOUD_MODEL_NAME,
  READ_ALOUD_MODEL_PROVIDER,
  READ_ALOUD_PREVIEW_SLOT,
  READ_ALOUD_SPEEDS,
  type ReadAloudQualityChoice,
  type ReadAloudEngine,
} from '../../constants/read-aloud';
import {
  formatReadAloudSize,
  readAloudModelPageUrl,
  removeReadAloudFiles,
} from '../../utils/readAloudModelFiles';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';
import { useEffectiveReadAloud } from '../../hooks/useEffectiveReadAloud';
import SwmAttributionCard from '../../components/model-hub/SwmAttributionCard';
import SwmAttributionSheet, {
  type SwmAttributionSheetData,
} from '../../components/bottomSheets/SwmAttributionSheet';

const ROW_ICON_SIZE = 20;

const speedLabel = (speed: number) => `${speed}×`;

const SPEED_OPTIONS = READ_ALOUD_SPEEDS.map((speed) => ({
  value: String(speed),
  label: speedLabel(speed),
}));

const ENGINE_OPTIONS: { value: ReadAloudEngine; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'gpu', label: 'GPU' },
  { value: 'cpu', label: 'CPU' },
];

const optionLabel = <T extends string>(
  options: { value: T; label: string }[],
  value: T
): string => options.find((option) => option.value === value)?.label ?? '';

const QUALITY_OPTIONS: { value: ReadAloudQualityChoice; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'fast', label: 'Fast' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'best', label: 'Best' },
];

const stopVoicePreview = () => {
  const reading = useReadAloudStore.getState();
  if (reading.messageId === READ_ALOUD_PREVIEW_SLOT) reading.stop();
};

export default function ReadAloudSettingsScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight();
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const readAloudSpeed = useSettingsStore((state) => state.readAloudSpeed);
  const setReadAloudSpeed = useSettingsStore(
    (state) => state.setReadAloudSpeed
  );
  const readAloudQuality = useSettingsStore((state) => state.readAloudQuality);
  const setReadAloudQuality = useSettingsStore(
    (state) => state.setReadAloudQuality
  );
  const readAloudEngine = useSettingsStore((state) => state.readAloudEngine);
  const setReadAloudEngine = useSettingsStore(
    (state) => state.setReadAloudEngine
  );
  const readAloudAuto = useSettingsStore((state) => state.readAloudAuto);
  const setReadAloudAuto = useSettingsStore((state) => state.setReadAloudAuto);
  const effective = useEffectiveReadAloud();
  const allowSlowPhone = useSettingsStore((state) => state.readAloudUseAnyway);
  const setAllowSlowPhone = useSettingsStore(
    (state) => state.setReadAloudUseAnyway
  );
  const { verdict } = effective;
  const readAloudPhase = useReadAloudStore((state) => state.phase);
  const voiceCreationPhase = useCustomVoiceStore((state) => state.phase);
  const { bytes: voiceModelBytes, refresh: refreshVoiceModelSize } =
    useReadAloudDiskUsage(`${readAloudPhase}:${voiceCreationPhase}`);
  const voiceModelBusy =
    readAloudPhase !== 'idle' || voiceCreationPhase !== 'idle';
  const { confirm, ConfirmElement } = useConfirm();
  const language = useReadAloudVoicesLanguageStore((state) => state.language);
  const setLanguage = useReadAloudVoicesLanguageStore(
    (state) => state.setLanguage
  );
  const refreshVoices = useCustomVoiceStore((state) => state.refresh);
  const removeVoice = useCustomVoiceStore((state) => state.remove);
  const languageSheetRef = useRef<BottomSheetModal | null>(null);
  const speedSheetRef = useRef<BottomSheetModal | null>(null);
  const qualitySheetRef = useRef<BottomSheetModal | null>(null);
  const engineSheetRef = useRef<BottomSheetModal | null>(null);
  const languageLabel = readAloudLanguageLabel(language);

  useEffect(() => {
    refreshVoices();
  }, [refreshVoices]);

  useEffect(() => stopVoicePreview, []);

  const handleSpeedChange = useCallback(
    (value: string) => setReadAloudSpeed(Number(value)),
    [setReadAloudSpeed]
  );

  const handleCreateVoice = useCallback(
    () => router.push('/read-aloud-custom-voice'),
    [router]
  );

  const handleDeleteVoice = useCallback(
    async (voice: CustomVoiceInfo) => {
      const confirmed = await confirm({
        title: `Delete ${voice.name}?`,
        message: 'This voice is removed from this device.',
        confirmLabel: 'Delete',
      });
      if (!confirmed) return;
      await useReadAloudStore.getState().stop();
      await removeVoice(voice.id);
      Toast.show({ type: 'defaultToast', text1: 'Voice deleted' });
    },
    [confirm, removeVoice]
  );

  const handleOpenQuality = useCallback(
    () => qualitySheetRef.current?.present(),
    []
  );

  const handleOpenEngine = useCallback(
    () => engineSheetRef.current?.present(),
    []
  );

  const handleOpenSpeed = useCallback(
    () => speedSheetRef.current?.present(),
    []
  );

  const handleOpenLanguage = useCallback(
    () => languageSheetRef.current?.present(),
    []
  );

  const handleLanguageChange = useCallback(
    (next: ReverbLanguage) => {
      if (next === language) return;
      stopVoicePreview();
      setLanguage(next);
    },
    [language, setLanguage]
  );

  const handleRemoveVoiceModel = useCallback(async () => {
    const confirmed = await confirm({
      title: 'Remove the voice model?',
      message:
        'Listening downloads it again when needed. Voices you created are kept.',
      confirmLabel: 'Remove',
    });
    if (!confirmed) return;

    try {
      await useReadAloudStore.getState().stop();
      await removeReadAloudFiles();
      Toast.show({ type: 'defaultToast', text1: 'Voice model removed' });
    } catch (error) {
      console.error('Error removing the voice model:', error);
      Toast.show({
        type: 'defaultToast',
        text1: 'Could not remove the voice model. Try again.',
      });
    }
    await refreshVoiceModelSize();
  }, [confirm, refreshVoiceModelSize]);

  const attributionSheetRef =
    useRef<BottomSheetModal<SwmAttributionSheetData> | null>(null);

  const handleOpenAttribution = useCallback(() => {
    attributionSheetRef.current?.present({
      family: READ_ALOUD_MODEL_NAME,
      provider: READ_ALOUD_MODEL_PROVIDER,
      role: 'original',
      modelUrl: readAloudModelPageUrl(),
    });
  }, []);

  const handleBack = useCallback(() => router.back(), [router]);

  return (
    <BottomSheetModalProvider>
      <View style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <SwmAttributionCard
            role="original"
            provider={READ_ALOUD_MODEL_PROVIDER}
            subtitle={READ_ALOUD_MODEL_NAME}
            onPress={handleOpenAttribution}
          />
          <SettingsSection title="Voice">
            <ReadAloudVoiceCarousel
              key={language}
              language={language}
              onDeleteVoice={handleDeleteVoice}
              onCreateVoice={handleCreateVoice}
            />
            <SettingsRow
              label={languageLabel}
              detail="Change"
              accessibilityLabel={`Language: ${languageLabel}`}
              onPress={handleOpenLanguage}
            />
          </SettingsSection>
          <SettingsSection title="Playback">
            <SettingsRow
              label="Speed"
              detail={speedLabel(readAloudSpeed)}
              accessibilityLabel={`Speed: ${speedLabel(readAloudSpeed)}`}
              onPress={handleOpenSpeed}
            />
            <SettingsToggleRow
              label="Play new answers automatically"
              value={readAloudAuto}
              onValueChange={setReadAloudAuto}
            />
            {verdict === 'too-slow' && (
              <SettingsToggleRow
                label="Use on this phone anyway"
                value={allowSlowPhone}
                onValueChange={setAllowSlowPhone}
              />
            )}
          </SettingsSection>
          <SettingsSection title="Advanced">
            <SettingsRow
              label="Quality"
              detail={optionLabel(QUALITY_OPTIONS, readAloudQuality)}
              accessibilityLabel={`Quality: ${optionLabel(QUALITY_OPTIONS, readAloudQuality)}`}
              onPress={handleOpenQuality}
            />
            {Platform.OS === 'android' && (
              <SettingsRow
                label="Engine"
                detail={optionLabel(ENGINE_OPTIONS, readAloudEngine)}
                accessibilityLabel={`Engine: ${optionLabel(ENGINE_OPTIONS, readAloudEngine)}`}
                onPress={handleOpenEngine}
              />
            )}
          </SettingsSection>
          <SettingsSection title="Storage">
            <SettingsRow
              label="Remove voice model"
              icon={
                <TrashIcon
                  width={ROW_ICON_SIZE}
                  height={ROW_ICON_SIZE}
                  style={styles.rowIcon}
                />
              }
              detail={
                voiceModelBytes > 0
                  ? formatReadAloudSize(voiceModelBytes)
                  : 'Not downloaded'
              }
              disabled={voiceModelBytes === 0 || voiceModelBusy}
              onPress={handleRemoveVoiceModel}
            />
          </SettingsSection>
        </ScrollView>
        <GlassScreenHeader title="Voice" onBack={handleBack} />
        <SwmAttributionSheet bottomSheetModalRef={attributionSheetRef} />
        <OptionListSheet
          bottomSheetModalRef={qualitySheetRef}
          title="Quality"
          options={QUALITY_OPTIONS}
          value={readAloudQuality}
          onSelect={setReadAloudQuality}
          testIDPrefix="read-aloud-quality"
          layout="row"
        />
        {Platform.OS === 'android' && (
          <OptionListSheet
            bottomSheetModalRef={engineSheetRef}
            title="Engine"
            options={ENGINE_OPTIONS}
            value={readAloudEngine}
            onSelect={setReadAloudEngine}
            testIDPrefix="read-aloud-engine"
            layout="row"
          />
        )}
        <OptionListSheet
          bottomSheetModalRef={speedSheetRef}
          title="Speed"
          options={SPEED_OPTIONS}
          value={String(readAloudSpeed)}
          onSelect={handleSpeedChange}
          testIDPrefix="read-aloud-speed"
          layout="row"
        />
        <ReadAloudLanguageSheet
          bottomSheetModalRef={languageSheetRef}
          language={language}
          onSelect={handleLanguageChange}
        />
        {ConfirmElement}
      </View>
    </BottomSheetModalProvider>
  );
}

const createStyles = (theme: Theme, headerHeight: number) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    scrollContent: {
      gap: space.six,
      paddingTop: headerHeight + space.six,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
    },
    rowIcon: {
      color: theme.text.primary,
    },
  });
