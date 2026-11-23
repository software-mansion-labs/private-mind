import React, { useCallback, useRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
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
import { SettingsChoiceRow } from '../../components/settings/SettingsChoiceRow';
import VolumeIcon from '../../assets/icons/volume.svg';
import TrashIcon from '../../assets/icons/trash.svg';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useReadAloudDiskUsage } from '../../hooks/useReadAloudDiskUsage';
import { useConfirm } from '../../hooks/useConfirm';
import { useCustomVoiceStore } from '../../store/customVoiceStore';
import { useReadAloudStore } from '../../store/readAloudStore';
import { useSettingsStore } from '../../store/settingsStore';
import {
  READ_ALOUD_MODEL_DESCRIPTION,
  READ_ALOUD_MODEL_NAME,
  READ_ALOUD_MODEL_PROVIDER,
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
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import {
  allQualityConfigKeys,
  type SpeedVerdict,
} from '../../utils/readAloudDelivery';
import { useEffectiveReadAloud } from '../../hooks/useEffectiveReadAloud';
import SwmAttributionCard from '../../components/model-hub/SwmAttributionCard';
import SwmAttributionSheet, {
  type SwmAttributionSheetData,
} from '../../components/bottomSheets/SwmAttributionSheet';
import ReplayIcon from '../../assets/icons/replay.svg';

const ROW_ICON_SIZE = 20;

const VERDICT_TEXT: Record<SpeedVerdict, string> = {
  'unknown': 'Speed is measured the first time you listen to an answer',
  'good': 'Works well on this phone',
  'slow': 'Slow on this phone — answers are prepared before they play',
  'too-slow': 'Too slow on this phone — turned off',
  'unusable': 'Could not start on this phone',
};

const SPEED_OPTIONS = READ_ALOUD_SPEEDS.map((speed) => ({
  value: String(speed),
  label: `${speed}×`,
}));

const ENGINE_OPTIONS: { value: ReadAloudEngine; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'gpu', label: 'GPU' },
  { value: 'cpu', label: 'CPU' },
];

const ENGINE_LABELS: Record<ReadAloudEngine, string> = {
  auto: 'Default',
  gpu: 'GPU',
  cpu: 'CPU',
};

const QUALITY_LABELS = {
  fast: 'Fast',
  balanced: 'Balanced',
  best: 'Best',
};

const QUALITY_OPTIONS: { value: ReadAloudQualityChoice; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'fast', label: 'Fast' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'best', label: 'Best' },
];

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
  const forgetSpeed = useSettingsStore((state) => state.forgetReadAloudSpeed);
  const clearFailedEngines = useSettingsStore(
    (state) => state.clearReadAloudFailedEngines
  );
  const { verdict } = effective;
  const handleTestAgain = useCallback(() => {
    const keys =
      readAloudQuality === 'auto'
        ? allQualityConfigKeys(Platform.OS, effective.engine)
        : [effective.configKey];
    keys.forEach(forgetSpeed);
    clearFailedEngines();
  }, [forgetSpeed, clearFailedEngines, readAloudQuality, effective]);
  const autoActive =
    readAloudQuality === 'auto' ||
    (Platform.OS === 'android' && readAloudEngine === 'auto');
  const autoUsing = [
    Platform.OS === 'android' ? ENGINE_LABELS[effective.engine] : null,
    QUALITY_LABELS[effective.quality],
  ]
    .filter(Boolean)
    .join(' · ');
  const readAloudPhase = useReadAloudStore((state) => state.phase);
  const voiceCreationPhase = useCustomVoiceStore((state) => state.phase);
  const { bytes: voiceModelBytes, refresh: refreshVoiceModelSize } =
    useReadAloudDiskUsage(`${readAloudPhase}:${voiceCreationPhase}`);
  const voiceModelBusy =
    readAloudPhase !== 'idle' || voiceCreationPhase !== 'idle';
  const { confirm, ConfirmElement } = useConfirm();

  const handleSpeedChange = useCallback(
    (value: string) => setReadAloudSpeed(Number(value)),
    [setReadAloudSpeed]
  );

  const handleOpenVoices = useCallback(
    () => router.push('/read-aloud-voices'),
    [router]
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
      role: 'optimized',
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
          <SettingsSection title="This phone">
            <Text style={styles.verdict} testID="read-aloud-verdict">
              {VERDICT_TEXT[verdict]}
            </Text>
            {autoActive && (
              <Text style={styles.verdict} testID="read-aloud-auto-using">
                Auto is using: {autoUsing}
              </Text>
            )}
            {verdict === 'too-slow' && (
              <SettingsToggleRow
                label="Use anyway"
                value={allowSlowPhone}
                onValueChange={setAllowSlowPhone}
              />
            )}
            <SettingsRow
              label="Test speed again"
              icon={
                <ReplayIcon
                  width={ROW_ICON_SIZE}
                  height={ROW_ICON_SIZE}
                  style={styles.rowIcon}
                />
              }
              onPress={handleTestAgain}
            />
          </SettingsSection>
          <SettingsSection title="Playback (experimental)">
            <SettingsChoiceRow
              label="Speed"
              options={SPEED_OPTIONS}
              value={String(readAloudSpeed)}
              onValueChange={handleSpeedChange}
            />
            <SettingsChoiceRow
              label="Quality"
              options={QUALITY_OPTIONS}
              value={readAloudQuality}
              onValueChange={setReadAloudQuality}
            />
            {Platform.OS === 'android' && (
              <SettingsChoiceRow
                label="Engine"
                options={ENGINE_OPTIONS}
                value={readAloudEngine}
                onValueChange={setReadAloudEngine}
              />
            )}
            <SettingsToggleRow
              label="Play new answers automatically"
              description="A finished answer in the open chat starts playing by itself."
              value={readAloudAuto}
              onValueChange={setReadAloudAuto}
            />
          </SettingsSection>
          <SettingsSection title="Reading voice">
            <SettingsRow
              label="Voices"
              icon={
                <VolumeIcon
                  width={ROW_ICON_SIZE}
                  height={ROW_ICON_SIZE}
                  style={styles.rowIcon}
                />
              }
              onPress={handleOpenVoices}
            />
          </SettingsSection>
          <SettingsSection title="Voice model">
            <Text style={styles.modelName}>{READ_ALOUD_MODEL_NAME}</Text>
            <Text style={styles.verdict}>{READ_ALOUD_MODEL_DESCRIPTION}</Text>
            <SwmAttributionCard
              role="optimized"
              provider={READ_ALOUD_MODEL_PROVIDER}
              onPress={handleOpenAttribution}
            />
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
        <GlassScreenHeader title="Listen to answers" onBack={handleBack} />
        <SwmAttributionSheet bottomSheetModalRef={attributionSheetRef} />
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
    modelName: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    verdict: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
