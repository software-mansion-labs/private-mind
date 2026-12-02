import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import PrimaryButton from '../../../components/PrimaryButton';
import TextFieldInput from '../../../components/TextFieldInput';
import { CustomKeyboardAvoidingView } from '../../../components/CustomKeyboardAvoidingView';
import ReadAloudLanguageSheet from '../../../components/bottomSheets/ReadAloudLanguageSheet';
import { SettingsRow } from '../../../components/settings/SettingsRow';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import { SettingsToggleRow } from '../../../components/settings/SettingsToggleRow';
import { CustomVoiceProgress } from '../../../components/settings/custom-voice/CustomVoiceProgress';
import { CustomVoiceRecorder } from '../../../components/settings/custom-voice/CustomVoiceRecorder';
import { CustomVoiceSample } from '../../../components/settings/custom-voice/CustomVoiceSample';
import { useCustomVoiceDraft } from '../../../hooks/useCustomVoiceDraft';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme } from '../../../styles/colors';
import { radius, space } from '../../../constants/design-system';
import { CUSTOM_VOICE_NAME_MAX_LENGTH } from '../../../constants/read-aloud';
import {
  CUSTOM_VOICE_CONSENT_LABEL,
  CUSTOM_VOICE_CREATE_BUTTON,
  CUSTOM_VOICE_LANGUAGE_LABEL,
  CUSTOM_VOICE_NAME_LABEL,
  CUSTOM_VOICE_NAME_SECTION,
  CUSTOM_VOICE_SAMPLE_SECTION,
  CUSTOM_VOICE_SCREEN_TITLE,
} from '../../../constants/copy/custom-voice';
import { readAloudLanguageAccessibilityLabel } from '../../../constants/copy/read-aloud-settings';

export default function ReadAloudCustomVoiceScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const draft = useCustomVoiceDraft();

  const handleBack = () => router.back();

  const renderSample = () => {
    if (!draft.clip) {
      return (
        <CustomVoiceRecorder
          sentence={draft.sentence}
          recording={draft.recording}
          recordedSeconds={draft.recordedSeconds}
          busy={draft.busy}
          onRecordPress={draft.toggleRecording}
          onChooseFile={draft.chooseFile}
        />
      );
    }
    return (
      <CustomVoiceSample
        clip={draft.clip}
        busy={draft.busy}
        onRemove={draft.removeSample}
      />
    );
  };

  return (
    <BottomSheetModalProvider>
      <CustomKeyboardAvoidingView
        underTransparentHeader
        style={styles.keyboardAvoidingView}
      >
        <View style={styles.container}>
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollViewContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <SettingsSection title={CUSTOM_VOICE_NAME_SECTION}>
              <TextFieldInput
                value={draft.name}
                onChangeText={draft.setName}
                placeholder={CUSTOM_VOICE_NAME_LABEL}
                borderRadius={radius.eighteen}
                accessibilityLabel={CUSTOM_VOICE_NAME_LABEL}
                maxLength={CUSTOM_VOICE_NAME_MAX_LENGTH}
                editable={!draft.creating}
              />
            </SettingsSection>
            <SettingsRow
              label={CUSTOM_VOICE_LANGUAGE_LABEL}
              detail={draft.languageLabel}
              accessibilityLabel={readAloudLanguageAccessibilityLabel(
                draft.languageLabel
              )}
              onPress={draft.openLanguageSheet}
              disabled={draft.creating}
            />
            <SettingsSection title={CUSTOM_VOICE_SAMPLE_SECTION}>
              {renderSample()}
            </SettingsSection>
            <SettingsToggleRow
              label={CUSTOM_VOICE_CONSENT_LABEL}
              value={draft.consent}
              onValueChange={draft.setConsent}
            />
            {draft.creating ? (
              <CustomVoiceProgress
                text={draft.progressText}
                onCancel={draft.cancelCreation}
              />
            ) : (
              <PrimaryButton
                text={CUSTOM_VOICE_CREATE_BUTTON}
                onPress={draft.createCustomVoice}
                disabled={!draft.canCreate}
              />
            )}
          </ScrollView>
        </View>
        <GlassScreenHeader
          title={CUSTOM_VOICE_SCREEN_TITLE}
          onBack={handleBack}
          sheet
        />
        <ReadAloudLanguageSheet
          bottomSheetModalRef={draft.languageSheetRef}
          language={draft.language}
          onSelect={draft.changeLanguage}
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
  });
