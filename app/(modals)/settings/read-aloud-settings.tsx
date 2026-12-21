import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import {
  BottomSheetModalProvider,
  type BottomSheetModal,
} from '@gorhom/bottom-sheet';
import Toast from 'react-native-toast-message';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import { SettingsRow } from '../../../components/settings/SettingsRow';
import { SettingsGroup } from '../../../components/settings/SettingsGroup';
import SettingsRowGroup from '../../../components/settings/SettingsRowGroup';
import SectionHeader from '../../../components/model-hub/SectionHeader';
import { SettingsToggleRow } from '../../../components/settings/SettingsToggleRow';
import TrashIcon from '../../../assets/icons/trash.svg';
import { ReadAloudVoiceCarousel } from '../../../components/settings/ReadAloudVoiceCarousel';
import ReadAloudLanguageSheet from '../../../components/bottomSheets/ReadAloudLanguageSheet';
import OptionListSheet from '../../../components/bottomSheets/OptionListSheet';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { useReadAloudDiskUsage } from '../../../hooks/read-aloud/useReadAloudDiskUsage';
import { useConfirm } from '../../../hooks/useConfirm';
import { useCustomVoiceStore } from '../../../store/customVoiceStore';
import { useReadAloudStore } from '../../../store/readAloudStore';
import { useSettingsStore } from '../../../store/settingsStore';
import { useReadAloudVoicesLanguageStore } from '../../../store/readAloudVoicesLanguageStore';
import type { CustomVoiceInfo } from '../../../utils/read-aloud/custom-voice/customVoiceFormat';
import { readAloudLanguageLabel } from '../../../utils/read-aloud/readAloudVoices';
import type { ReverbLanguage } from 'react-native-executorch';
import {
  READ_ALOUD_MODEL_NAME,
  READ_ALOUD_MODEL_PROVIDER,
  READ_ALOUD_PREVIEW_SLOT,
  READ_ALOUD_SPEEDS,
  type ReadAloudQualityChoice,
} from '../../../constants/read-aloud';
import {
  formatReadAloudSize,
  removeReadAloudFiles,
} from '../../../utils/read-aloud/readAloudModelFiles';
import { Theme } from '../../../styles/colors';
import { space } from '../../../constants/design-system';
import { useEffectiveReadAloud } from '../../../hooks/read-aloud/useEffectiveReadAloud';
import SwmAttributionCard from '../../../components/model-hub/SwmAttributionCard';
import {
  READ_ALOUD_DELETE_VOICE_CONFIRM_LABEL,
  READ_ALOUD_DELETE_VOICE_MESSAGE,
  READ_ALOUD_MODEL_REMOVE_FAILED_TOAST,
  READ_ALOUD_MODEL_REMOVED_TOAST,
  READ_ALOUD_QUALITY_OPTION_LABELS,
  READ_ALOUD_REMOVE_MODEL_CONFIRM_LABEL,
  READ_ALOUD_REMOVE_MODEL_MESSAGE,
  READ_ALOUD_REMOVE_MODEL_TITLE,
  READ_ALOUD_SETTINGS_ADVANCED_SECTION,
  READ_ALOUD_SETTINGS_AUTOPLAY_LABEL,
  READ_ALOUD_SETTINGS_LANGUAGE_LABEL,
  READ_ALOUD_SETTINGS_MODEL_NOT_DOWNLOADED,
  READ_ALOUD_SETTINGS_PLAYBACK_SECTION,
  READ_ALOUD_SETTINGS_QUALITY_LABEL,
  READ_ALOUD_SETTINGS_REMOVE_MODEL_LABEL,
  READ_ALOUD_SETTINGS_SPEED_LABEL,
  READ_ALOUD_SETTINGS_STORAGE_SECTION,
  READ_ALOUD_SETTINGS_TITLE,
  READ_ALOUD_SETTINGS_USE_ANYWAY_LABEL,
  READ_ALOUD_SETTINGS_VOICE_SECTION,
  READ_ALOUD_VOICE_DELETED_TOAST,
  readAloudDeleteVoiceTitle,
  readAloudLanguageAccessibilityLabel,
  readAloudQualityAccessibilityLabel,
  readAloudSpeedAccessibilityLabel,
  readAloudSpeedCopy,
} from '../../../constants/copy/read-aloud-settings';

const ROW_ICON_SIZE = 20;

const SPEED_OPTIONS = READ_ALOUD_SPEEDS.map((speed) => ({
  value: String(speed),
  label: readAloudSpeedCopy(speed),
}));

const optionLabel = <T extends string>(
  options: { value: T; label: string }[],
  value: T
): string => options.find((option) => option.value === value)?.label ?? '';

const QUALITY_CHOICES: ReadAloudQualityChoice[] = [
  'auto',
  'fast',
  'balanced',
  'best',
];

const QUALITY_OPTIONS = QUALITY_CHOICES.map((value) => ({
  value,
  label: READ_ALOUD_QUALITY_OPTION_LABELS[value],
}));

const stopVoicePreview = () => {
  const reading = useReadAloudStore.getState();
  if (reading.messageId === READ_ALOUD_PREVIEW_SLOT) reading.stop();
};

export default function ReadAloudSettingsScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const readAloudSpeed = useSettingsStore((state) => state.readAloudSpeed);
  const setReadAloudSpeed = useSettingsStore(
    (state) => state.setReadAloudSpeed
  );
  const readAloudQuality = useSettingsStore((state) => state.readAloudQuality);
  const setReadAloudQuality = useSettingsStore(
    (state) => state.setReadAloudQuality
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
    () => router.push('/settings/read-aloud-custom-voice'),
    [router]
  );

  const handleDeleteVoice = useCallback(
    async (voice: CustomVoiceInfo) => {
      const confirmed = await confirm({
        title: readAloudDeleteVoiceTitle(voice.name),
        message: READ_ALOUD_DELETE_VOICE_MESSAGE,
        confirmLabel: READ_ALOUD_DELETE_VOICE_CONFIRM_LABEL,
      });
      if (!confirmed) return;
      await useReadAloudStore.getState().stop();
      await removeVoice(voice.id);
      Toast.show({
        type: 'defaultToast',
        text1: READ_ALOUD_VOICE_DELETED_TOAST,
      });
    },
    [confirm, removeVoice]
  );

  const handleOpenQuality = useCallback(
    () => qualitySheetRef.current?.present(),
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
      title: READ_ALOUD_REMOVE_MODEL_TITLE,
      message: READ_ALOUD_REMOVE_MODEL_MESSAGE,
      confirmLabel: READ_ALOUD_REMOVE_MODEL_CONFIRM_LABEL,
    });
    if (!confirmed) return;

    try {
      await useReadAloudStore.getState().stop();
      useReadAloudStore.getState().forgetVoiceFiles();
      await removeReadAloudFiles();
      Toast.show({
        type: 'defaultToast',
        text1: READ_ALOUD_MODEL_REMOVED_TOAST,
      });
    } catch (error) {
      console.error('Error removing the voice model:', error);
      Toast.show({
        type: 'defaultToast',
        text1: READ_ALOUD_MODEL_REMOVE_FAILED_TOAST,
      });
    }
    await refreshVoiceModelSize();
  }, [confirm, refreshVoiceModelSize]);

  const handleOpenAttribution = useCallback(
    () => router.push('/settings/read-aloud-attribution'),
    [router]
  );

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
          <View style={styles.voiceSection}>
            <SectionHeader title={READ_ALOUD_SETTINGS_VOICE_SECTION} />
            <ReadAloudVoiceCarousel
              key={language}
              language={language}
              onDeleteVoice={handleDeleteVoice}
              onCreateVoice={handleCreateVoice}
            />
            <SettingsRowGroup separatorInset={0}>
              <SettingsRow
                label={READ_ALOUD_SETTINGS_LANGUAGE_LABEL}
                value={languageLabel}
                accessibilityLabel={readAloudLanguageAccessibilityLabel(
                  languageLabel
                )}
                onPress={handleOpenLanguage}
                showChevron
              />
            </SettingsRowGroup>
          </View>
          <SettingsGroup title={READ_ALOUD_SETTINGS_PLAYBACK_SECTION}>
            <SettingsRow
              label={READ_ALOUD_SETTINGS_SPEED_LABEL}
              value={readAloudSpeedCopy(readAloudSpeed)}
              accessibilityLabel={readAloudSpeedAccessibilityLabel(
                readAloudSpeedCopy(readAloudSpeed)
              )}
              onPress={handleOpenSpeed}
              showChevron
            />
            <SettingsToggleRow
              label={READ_ALOUD_SETTINGS_AUTOPLAY_LABEL}
              value={readAloudAuto}
              onValueChange={setReadAloudAuto}
            />
            {verdict === 'too-slow' && (
              <SettingsToggleRow
                label={READ_ALOUD_SETTINGS_USE_ANYWAY_LABEL}
                value={allowSlowPhone}
                onValueChange={setAllowSlowPhone}
              />
            )}
          </SettingsGroup>
          <SettingsGroup title={READ_ALOUD_SETTINGS_ADVANCED_SECTION}>
            <SettingsRow
              label={READ_ALOUD_SETTINGS_QUALITY_LABEL}
              value={optionLabel(QUALITY_OPTIONS, readAloudQuality)}
              accessibilityLabel={readAloudQualityAccessibilityLabel(
                optionLabel(QUALITY_OPTIONS, readAloudQuality)
              )}
              onPress={handleOpenQuality}
              showChevron
            />
          </SettingsGroup>
          <SettingsGroup title={READ_ALOUD_SETTINGS_STORAGE_SECTION}>
            <SettingsRow
              label={READ_ALOUD_SETTINGS_REMOVE_MODEL_LABEL}
              icon={
                <TrashIcon
                  width={ROW_ICON_SIZE}
                  height={ROW_ICON_SIZE}
                  style={styles.rowIcon}
                />
              }
              value={
                voiceModelBytes > 0
                  ? formatReadAloudSize(voiceModelBytes)
                  : READ_ALOUD_SETTINGS_MODEL_NOT_DOWNLOADED
              }
              disabled={voiceModelBytes === 0 || voiceModelBusy}
              onPress={handleRemoveVoiceModel}
            />
          </SettingsGroup>
        </ScrollView>
        <GlassScreenHeader
          title={READ_ALOUD_SETTINGS_TITLE}
          onBack={handleBack}
          sheet
        />
        <OptionListSheet
          bottomSheetModalRef={qualitySheetRef}
          title={READ_ALOUD_SETTINGS_QUALITY_LABEL}
          options={QUALITY_OPTIONS}
          value={readAloudQuality}
          onSelect={setReadAloudQuality}
          testIDPrefix="read-aloud-quality"
          layout="row"
        />
        <OptionListSheet
          bottomSheetModalRef={speedSheetRef}
          title={READ_ALOUD_SETTINGS_SPEED_LABEL}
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
    voiceSection: {
      gap: space.two,
    },
    rowIcon: {
      color: theme.text.primary,
    },
  });
