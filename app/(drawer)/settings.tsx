import React, { useCallback } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { router, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import Toast from 'react-native-toast-message';
import useDefaultHeader from '../../hooks/useDefaultHeader';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { SettingsSection } from '../../components/settings/SettingsSection';
import { SettingsToggleRow } from '../../components/settings/SettingsToggleRow';
import { SettingsChoiceRow } from '../../components/settings/SettingsChoiceRow';
import { GlassScrollEdge } from '../../components/chat-screen/GlassScrollEdge';
import EditIcon from '../../assets/icons/edit.svg';
import InfoCircleIcon from '../../assets/icons/info-circle.svg';
import BenchmarkIcon from '../../assets/icons/benchmark.svg';
import DownloadIcon from '../../assets/icons/download.svg';
import VolumeIcon from '../../assets/icons/volume.svg';
import TrashIcon from '../../assets/icons/trash.svg';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useReadAloudDiskUsage } from '../../hooks/useReadAloudDiskUsage';
import { useConfirm } from '../../hooks/useConfirm';
import { useImportChat } from '../../hooks/useImportChat';
import { useVectorStore } from '../../context/VectorStoreContext';
import { useChatStore } from '../../store/chatStore';
import { useLLMStore } from '../../store/llmStore';
import { useCustomVoiceStore } from '../../store/customVoiceStore';
import { useReadAloudStore } from '../../store/readAloudStore';
import {
  type ThemePreference,
  useSettingsStore,
} from '../../store/settingsStore';
import {
  READ_ALOUD_SPEEDS,
  type ReadAloudQuality,
  type ReadAloudEngine,
} from '../../constants/read-aloud';
import {
  formatReadAloudSize,
  removeReadAloudFiles,
} from '../../utils/readAloudModelFiles';
import { Feedback } from '../../utils/Feedback';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const SPEED_OPTIONS = READ_ALOUD_SPEEDS.map((speed) => ({
  value: String(speed),
  label: `${speed}×`,
}));

const ENGINE_OPTIONS: { value: ReadAloudEngine; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'gpu', label: 'GPU' },
  { value: 'cpu', label: 'CPU' },
];

const QUALITY_OPTIONS: { value: ReadAloudQuality; label: string }[] = [
  { value: 'fast', label: 'Fast' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'best', label: 'Best' },
];

const SettingsScreen = () => {
  useDefaultHeader({ glass: true });
  const navigation = useRouter();
  const headerHeight = useHeaderHeight();
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const showPerformanceMetrics = useSettingsStore(
    (state) => state.showPerformanceMetrics
  );
  const setShowPerformanceMetrics = useSettingsStore(
    (state) => state.setShowPerformanceMetrics
  );
  const themePreference = useSettingsStore((state) => state.themePreference);
  const setThemePreference = useSettingsStore(
    (state) => state.setThemePreference
  );
  const readAloudSpeed = useSettingsStore((state) => state.readAloudSpeed);
  const setReadAloudSpeed = useSettingsStore(
    (state) => state.setReadAloudSpeed
  );
  const readAloudQuality = useSettingsStore((state) => state.readAloudQuality);
  const readAloudEngine = useSettingsStore((state) => state.readAloudEngine);
  const setReadAloudEngine = useSettingsStore(
    (state) => state.setReadAloudEngine
  );
  const setReadAloudQuality = useSettingsStore(
    (state) => state.setReadAloudQuality
  );
  const readAloudAuto = useSettingsStore((state) => state.readAloudAuto);
  const setReadAloudAuto = useSettingsStore((state) => state.setReadAloudAuto);
  const readAloudPhase = useReadAloudStore((state) => state.phase);
  const voiceCreationPhase = useCustomVoiceStore((state) => state.phase);
  const { bytes: voiceModelBytes, refresh: refreshVoiceModelSize } =
    useReadAloudDiskUsage(`${readAloudPhase}:${voiceCreationPhase}`);
  const voiceModelBusy =
    readAloudPhase !== 'idle' || voiceCreationPhase !== 'idle';
  const deleteAllChats = useChatStore((state) => state.deleteAllChats);
  const { vectorStore } = useVectorStore();
  const { confirm, ConfirmElement } = useConfirm();
  const importChat = useImportChat();

  const handleSpeedChange = useCallback(
    (value: string) => setReadAloudSpeed(Number(value)),
    [setReadAloudSpeed]
  );

  const handleRemoveVoiceModel = useCallback(async () => {
    const confirmed = await confirm({
      title: 'Remove the voice model?',
      message:
        'Reading aloud downloads it again when needed. Voices you created are kept.',
      confirmLabel: 'Remove',
    });
    if (!confirmed) return;

    try {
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

  const handleDeleteAllChats = useCallback(async () => {
    const confirmed = await confirm({
      title: 'Delete all chats?',
      message: 'This permanently removes every chat and its messages.',
      confirmLabel: 'Delete',
    });
    if (!confirmed) return;

    try {
      const llm = useLLMStore.getState();
      llm.interrupt();
      await llm.setActiveChatId(null);
      await deleteAllChats(vectorStore ?? undefined);
      Feedback.destructive();
      Toast.show({ type: 'defaultToast', text1: 'All chats deleted' });
      router.replace('/');
    } catch (error) {
      console.error('Error deleting all chats:', error);
      Alert.alert('Error', 'Failed to delete chats. Please try again.');
    }
  }, [confirm, deleteAllChats, vectorStore]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <SettingsSection title="Personalization">
          <SettingsRow
            label="Custom instructions"
            icon={<EditIcon width={20} height={20} style={styles.rowIcon} />}
            onPress={() => navigation.push('/custom-system-prompt')}
          />
        </SettingsSection>
        <SettingsSection title="Appearance">
          <SettingsChoiceRow
            label="Theme"
            options={THEME_OPTIONS}
            value={themePreference}
            onValueChange={setThemePreference}
          />
        </SettingsSection>
        <SettingsSection title="Chat">
          <SettingsToggleRow
            label="Response speed stats"
            description="Show what each answer cost: document and web retrieval, time to first token, tokens per second."
            icon={
              <BenchmarkIcon width={20} height={20} style={styles.rowIcon} />
            }
            value={showPerformanceMetrics}
            onValueChange={setShowPerformanceMetrics}
          />
        </SettingsSection>
        <SettingsSection title="Read aloud (experimental)">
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
            label="Read new answers automatically"
            description="A finished answer in the open chat starts reading by itself."
            value={readAloudAuto}
            onValueChange={setReadAloudAuto}
          />
          <SettingsRow
            label="Voices"
            icon={<VolumeIcon width={20} height={20} style={styles.rowIcon} />}
            onPress={() => navigation.push('/read-aloud-voices')}
          />
          <SettingsRow
            label="Remove voice model"
            icon={<TrashIcon width={20} height={20} style={styles.rowIcon} />}
            detail={
              voiceModelBytes > 0
                ? formatReadAloudSize(voiceModelBytes)
                : 'Not downloaded'
            }
            disabled={voiceModelBytes === 0 || voiceModelBusy}
            onPress={handleRemoveVoiceModel}
          />
        </SettingsSection>
        <SettingsSection title="Data controls">
          <SettingsRow
            label="Import chat"
            icon={
              <DownloadIcon width={20} height={20} style={styles.rowIcon} />
            }
            onPress={importChat}
          />
          <SettingsRow
            label="Delete all chats"
            icon={
              <TrashIcon
                width={20}
                height={20}
                style={styles.destructiveIcon}
              />
            }
            onPress={handleDeleteAllChats}
            destructive
          />
        </SettingsSection>
        <SettingsSection title="About">
          <SettingsRow
            label="App info"
            icon={
              <InfoCircleIcon width={20} height={20} style={styles.rowIcon} />
            }
            onPress={() => navigation.push('/app-info')}
          />
        </SettingsSection>
      </ScrollView>
      <GlassScrollEdge anchor={headerHeight} />
      {ConfirmElement}
    </View>
  );
};

export default SettingsScreen;

const createStyles = (theme: Theme, headerHeight: number) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    scrollContent: {
      gap: space.six,
      paddingTop: headerHeight + 24,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + 16,
    },
    rowIcon: {
      color: theme.text.primary,
    },
    destructiveIcon: {
      color: theme.text.error,
    },
  });
