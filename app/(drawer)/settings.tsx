import React, { useCallback } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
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
import { useConfirm } from '../../hooks/useConfirm';
import { useImportChat } from '../../hooks/useImportChat';
import { useVectorStore } from '../../context/VectorStoreContext';
import { useChatStore } from '../../store/chatStore';
import { useLLMStore } from '../../store/llmStore';
import {
  type ThemePreference,
  useSettingsStore,
} from '../../store/settingsStore';
import { Feedback } from '../../utils/Feedback';
import { hasReadAloudRam } from '../../utils/readAloudSupport';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';

const ROW_ICON_SIZE = 20;

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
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
  const deleteAllChats = useChatStore((state) => state.deleteAllChats);
  const { vectorStore } = useVectorStore();
  const { confirm, ConfirmElement } = useConfirm();
  const importChat = useImportChat();
  const readAloudSettingsReachable = hasReadAloudRam();

  const handleOpenReadAloud = useCallback(
    () => navigation.push('/read-aloud-settings'),
    [navigation]
  );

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
            icon={
              <EditIcon
                width={ROW_ICON_SIZE}
                height={ROW_ICON_SIZE}
                style={styles.rowIcon}
              />
            }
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
              <BenchmarkIcon
                width={ROW_ICON_SIZE}
                height={ROW_ICON_SIZE}
                style={styles.rowIcon}
              />
            }
            value={showPerformanceMetrics}
            onValueChange={setShowPerformanceMetrics}
          />
        </SettingsSection>
        {readAloudSettingsReachable && (
          <SettingsSection title="Audio">
            <SettingsRow
              label="Listen to answers"
              icon={
                <VolumeIcon
                  width={ROW_ICON_SIZE}
                  height={ROW_ICON_SIZE}
                  style={styles.rowIcon}
                />
              }
              onPress={handleOpenReadAloud}
            />
          </SettingsSection>
        )}
        <SettingsSection title="Data controls">
          <SettingsRow
            label="Import chat"
            icon={
              <DownloadIcon
                width={ROW_ICON_SIZE}
                height={ROW_ICON_SIZE}
                style={styles.rowIcon}
              />
            }
            onPress={importChat}
          />
          <SettingsRow
            label="Delete all chats"
            icon={
              <TrashIcon
                width={ROW_ICON_SIZE}
                height={ROW_ICON_SIZE}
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
              <InfoCircleIcon
                width={ROW_ICON_SIZE}
                height={ROW_ICON_SIZE}
                style={styles.rowIcon}
              />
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
      paddingTop: headerHeight + space.six,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
    },
    rowIcon: {
      color: theme.text.primary,
    },
    destructiveIcon: {
      color: theme.text.error,
    },
  });
