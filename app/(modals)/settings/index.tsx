import React, { useCallback } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { router, useRouter } from 'expo-router';
import Toast from 'react-native-toast-message';
import { SettingsRow } from '../../../components/settings/SettingsRow';
import { SettingsGroup } from '../../../components/settings/SettingsGroup';
import { SettingsToggleRow } from '../../../components/settings/SettingsToggleRow';
import { ThemePicker } from '../../../components/settings/ThemePicker';
import { ContextSizeSettingRow } from '../../../components/settings/ContextSizeSettingRow';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import EditIcon from '../../../assets/icons/edit.svg';
import InfoCircleIcon from '../../../assets/icons/info-circle.svg';
import BenchmarkIcon from '../../../assets/icons/benchmark.svg';
import WrenchIcon from '../../../assets/icons/wrench.svg';
import DownloadIcon from '../../../assets/icons/download.svg';
import TrashIcon from '../../../assets/icons/trash.svg';
import BookIcon from '../../../assets/icons/book-open.svg';
import StarIcon from '../../../assets/icons/star.svg';
import ShareIcon from '../../../assets/icons/upload.svg';
import ChatIcon from '../../../assets/icons/chat.svg';
import PhoneIcon from '../../../assets/icons/phone.svg';
import VolumeIcon from '../../../assets/icons/volume.svg';
import CopyIcon from '../../../assets/icons/copy.svg';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { useConfirm } from '../../../hooks/useConfirm';
import { useImportChat } from '../../../hooks/useImportChat';
import { useHasUsage } from '../../../hooks/useHasUsage';
import { useStoredErrorReports } from '../../../hooks/useStoredErrorReports';
import { useVectorStore } from '../../../context/VectorStoreContext';
import { useChatStore } from '../../../store/chatStore';
import { useLLMStore } from '../../../store/llmStore';
import { useSettingsStore } from '../../../store/settingsStore';
import { Feedback } from '../../../utils/Feedback';
import { rateApp } from '../../../utils/rateApp';
import { SHARE_APP_ROW_LABEL } from '../../../constants/copy/share-app';
import { shareApp } from '../../../utils/shareApp';
import { FEEDBACK_ROW_LABEL } from '../../../constants/copy/feedback';
import { openFeedback } from '../../../utils/feedbackLink';
import { copyErrorReports } from '../../../utils/copyErrorReports';
import {
  COPY_ERROR_REPORT_ROW_HINT,
  COPY_ERROR_REPORT_ROW_LABEL,
} from '../../../constants/copy/error-report';
import { currentAppVersion } from '../../../utils/appVersion';
import { hasReadAloudRam } from '../../../utils/read-aloud/readAloudSupport';
import { readAloudLanguageLabel } from '../../../utils/read-aloud/readAloudVoices';
import { useReadAloudVoicesLanguageStore } from '../../../store/readAloudVoicesLanguageStore';
import { Theme } from '../../../styles/colors';
import ArrowUpRightIcon from '../../../assets/icons/arrow-up-right.svg';
import { useModelStore } from '../../../store/modelStore';
import { isHostedModel, runsOnOwnNetwork } from '../../../utils/hostedModel';
import {
  AUTO_HYBRID_DESCRIPTION,
  AUTO_HYBRID_LABEL,
  DOCUMENTS_TO_COMPUTER_DESCRIPTION,
  DOCUMENTS_TO_COMPUTER_LABEL,
} from '../../../constants/hosted-models';
import { SETTINGS_ROW_LABEL } from '../../../constants/copy/share';
import { space } from '../../../constants/design-system';
import {
  SETTINGS_AUDIO_GROUP_TITLE,
  SETTINGS_VOICE_ROW_LABEL,
  settingsVoiceRowAccessibilityLabel,
} from '../../../constants/copy/read-aloud-settings';

const TOOLS_DESCRIPTION = Platform.select({
  ios: 'Let LFM 3 use tools: date and time, calculator, units, battery and storage, your documents and earlier chats, your calendar and contacts, and the web when Web is on. Music, adding or moving calendar events, texts, emails, calls, copying, links and maps always ask you first.',
  default:
    'Let LFM 3 use tools: date and time, calculator, units, battery and storage, your documents and earlier chats, your calendar and contacts, messages you receive (after you allow notification access), and the web when Web is on. Timers, reminders, music, the flashlight, adding or moving calendar events, texts, emails, calls, copying and opening apps, links or maps always ask you first.',
});

const SettingsScreen = () => {
  const navigation = useRouter();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const showPerformanceMetrics = useSettingsStore(
    (state) => state.showPerformanceMetrics
  );
  const setShowPerformanceMetrics = useSettingsStore(
    (state) => state.setShowPerformanceMetrics
  );
  const sendsHardQuestionsToBiggerModel = useSettingsStore(
    (state) => state.sendsHardQuestionsToBiggerModel
  );
  const setSendsHardQuestionsToBiggerModel = useSettingsStore(
    (state) => state.setSendsHardQuestionsToBiggerModel
  );
  const hasConnectedModel = useModelStore((state) =>
    state.models.some(isHostedModel)
  );
  const sendsDocumentsToOwnComputer = useSettingsStore(
    (state) => state.sendsDocumentsToOwnComputer
  );
  const setSendsDocumentsToOwnComputer = useSettingsStore(
    (state) => state.setSendsDocumentsToOwnComputer
  );
  const hasModelOnOwnNetwork = useModelStore((state) =>
    state.models.some(runsOnOwnNetwork)
  );
  const themePreference = useSettingsStore((state) => state.themePreference);
  const setThemePreference = useSettingsStore(
    (state) => state.setThemePreference
  );
  const toolCallingEnabled = useSettingsStore(
    (state) => state.toolCallingEnabled
  );
  const setToolCallingEnabled = useSettingsStore(
    (state) => state.setToolCallingEnabled
  );
  const hapticsEnabled = useSettingsStore((state) => state.hapticsEnabled);
  const setHapticsEnabled = useSettingsStore(
    (state) => state.setHapticsEnabled
  );
  const hasCustomInstructions = useSettingsStore(
    (state) => state.customSystemPrompt.length > 0
  );
  const deleteAllChats = useChatStore((state) => state.deleteAllChats);
  const { vectorStore } = useVectorStore();
  const { confirm, ConfirmElement } = useConfirm();
  const importChat = useImportChat();
  const readAloudSettingsReachable = hasReadAloudRam();
  const voiceLanguage = useReadAloudVoicesLanguageStore(
    (state) => state.language
  );
  const voiceLanguageLabel = readAloudLanguageLabel(voiceLanguage);
  const errorReports = useStoredErrorReports();

  const handleHapticsChange = useCallback(
    (enabled: boolean) => {
      setHapticsEnabled(enabled);
      if (enabled) Feedback.toggleOn();
    },
    [setHapticsEnabled]
  );

  const handleOpenCustomInstructions = () =>
    navigation.push('/settings/custom-system-prompt');
  const handleOpenReadAloud = () =>
    navigation.push('/settings/read-aloud-settings');
  const handleOpenAppInfo = () => navigation.push('/settings/app-info');
  const hasUsage = useHasUsage();
  const handleOpenMyPrivateMind = () =>
    navigation.push('/settings/my-private-mind');
  const handleCopyErrorReport = () => copyErrorReports(errorReports);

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
      router.dismissTo('/');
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
        <SettingsGroup title="General">
          <ThemePicker
            value={themePreference}
            onValueChange={setThemePreference}
          />
          <SettingsToggleRow
            label="Haptic feedback"
            icon={<PhoneIcon width={20} height={20} style={styles.rowIcon} />}
            value={hapticsEnabled}
            onValueChange={handleHapticsChange}
            testID="settings-haptics-switch"
          />
        </SettingsGroup>
        <SettingsGroup title="Chat">
          <SettingsRow
            label="Custom instructions"
            icon={<EditIcon width={20} height={20} style={styles.rowIcon} />}
            value={hasCustomInstructions ? 'On' : 'Off'}
            valueTestID="settings-custom-instructions-value"
            onPress={handleOpenCustomInstructions}
            showChevron
          />
          <ContextSizeSettingRow />
          <SettingsToggleRow
            label="Response speed stats"
            description="Show retrieval time, time to first token and tokens per second under each answer."
            icon={
              <BenchmarkIcon width={20} height={20} style={styles.rowIcon} />
            }
            value={showPerformanceMetrics}
            onValueChange={setShowPerformanceMetrics}
            testID="settings-speed-stats-switch"
          />
          {hasConnectedModel && (
            <SettingsToggleRow
              label={AUTO_HYBRID_LABEL}
              description={AUTO_HYBRID_DESCRIPTION}
              icon={
                <ArrowUpRightIcon
                  width={20}
                  height={20}
                  style={styles.rowIcon}
                />
              }
              value={sendsHardQuestionsToBiggerModel}
              onValueChange={setSendsHardQuestionsToBiggerModel}
              testID="settings-auto-hybrid-switch"
            />
          )}
          {hasModelOnOwnNetwork && (
            <SettingsToggleRow
              label={DOCUMENTS_TO_COMPUTER_LABEL}
              description={DOCUMENTS_TO_COMPUTER_DESCRIPTION}
              icon={
                <ArrowUpRightIcon
                  width={20}
                  height={20}
                  style={styles.rowIcon}
                />
              }
              value={sendsDocumentsToOwnComputer}
              onValueChange={setSendsDocumentsToOwnComputer}
              testID="settings-documents-to-computer-switch"
            />
          )}
          <SettingsToggleRow
            label="Tools (experimental)"
            description={TOOLS_DESCRIPTION}
            icon={<WrenchIcon width={20} height={20} style={styles.rowIcon} />}
            value={toolCallingEnabled}
            onValueChange={setToolCallingEnabled}
            testID="settings-tools-switch"
          />
        </SettingsGroup>
        {readAloudSettingsReachable && (
          <SettingsGroup title={SETTINGS_AUDIO_GROUP_TITLE}>
            <SettingsRow
              label={SETTINGS_VOICE_ROW_LABEL}
              icon={
                <VolumeIcon width={20} height={20} style={styles.rowIcon} />
              }
              value={voiceLanguageLabel}
              valueTestID="settings-voice-language-value"
              accessibilityLabel={settingsVoiceRowAccessibilityLabel(
                voiceLanguageLabel
              )}
              onPress={handleOpenReadAloud}
              showChevron
            />
          </SettingsGroup>
        )}
        <SettingsGroup title="Data">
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
        </SettingsGroup>
        <SettingsGroup title="Help us grow">
          <SettingsRow
            label={SETTINGS_ROW_LABEL}
            icon={<BookIcon width={20} height={20} style={styles.rowIcon} />}
            onPress={handleOpenMyPrivateMind}
            disabled={!hasUsage}
            showChevron
          />
          <SettingsRow
            label="Rate the app"
            icon={<StarIcon width={20} height={20} style={styles.rowIcon} />}
            onPress={rateApp}
          />
          <SettingsRow
            label={SHARE_APP_ROW_LABEL}
            icon={<ShareIcon width={20} height={20} style={styles.rowIcon} />}
            onPress={shareApp}
          />
          <SettingsRow
            label={FEEDBACK_ROW_LABEL}
            icon={<ChatIcon width={20} height={20} style={styles.rowIcon} />}
            onPress={openFeedback}
          />
          {errorReports.length > 0 && (
            <SettingsRow
              label={COPY_ERROR_REPORT_ROW_LABEL}
              icon={<CopyIcon width={20} height={20} style={styles.rowIcon} />}
              accessibilityHint={COPY_ERROR_REPORT_ROW_HINT}
              onPress={handleCopyErrorReport}
              testID="settings-copy-error-report"
            />
          )}
        </SettingsGroup>
        <SettingsGroup title="About">
          <SettingsRow
            label="App info"
            icon={
              <InfoCircleIcon width={20} height={20} style={styles.rowIcon} />
            }
            value={`v${currentAppVersion()}`}
            onPress={handleOpenAppInfo}
            showChevron
          />
        </SettingsGroup>
      </ScrollView>
      <GlassScreenHeader
        title="Settings"
        icon="close"
        onBack={() => navigation.back()}
        sheet
      />
      {ConfirmElement}
    </View>
  );
};

export default SettingsScreen;
export { default as ErrorBoundary } from '../../../components/ScreenErrorFallback';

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
      paddingBottom: theme.insets.bottom + 16,
    },
    rowIcon: {
      color: theme.text.primary,
    },
    destructiveIcon: {
      color: theme.text.error,
    },
  });
