import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import PrimaryButton from '../../../components/PrimaryButton';
import SectionHeader from '../../../components/model-hub/SectionHeader';
import { CustomKeyboardAvoidingView } from '../../../components/CustomKeyboardAvoidingView';
import ReadAloudLanguageSheet from '../../../components/bottomSheets/ReadAloudLanguageSheet';
import { SettingsRow } from '../../../components/settings/SettingsRow';
import SettingsRowGroup from '../../../components/settings/SettingsRowGroup';
import { SettingsToggleRow } from '../../../components/settings/SettingsToggleRow';
import { CustomVoiceProgress } from '../../../components/settings/custom-voice/CustomVoiceProgress';
import { CustomVoiceRecorder } from '../../../components/settings/custom-voice/CustomVoiceRecorder';
import { CustomVoiceSample } from '../../../components/settings/custom-voice/CustomVoiceSample';
import { useCustomVoiceDraft } from '../../../hooks/read-aloud/useCustomVoiceDraft';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { TEXT_SELECTION, Theme } from '../../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../../styles/fontStyles';
import {
  radius,
  space,
  stroke,
  textStyles,
} from '../../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../../constants/font-scale';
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
  const { styles, theme } = useThemedStyles(createStyles, headerHeight);
  const [nameFocused, setNameFocused] = useState(false);
  const draft = useCustomVoiceDraft();

  const handleBack = () => router.back();
  const handleNameFocus = () => setNameFocused(true);
  const handleNameBlur = () => setNameFocused(false);

  const renderSample = () => {
    if (!draft.clip) {
      return (
        <CustomVoiceRecorder
          prompt={draft.prompt}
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
            <View style={styles.section}>
              <SectionHeader title={CUSTOM_VOICE_NAME_SECTION} />
              <View
                style={[
                  styles.inputCard,
                  nameFocused && styles.inputCardFocused,
                ]}
              >
                <TextInput
                  {...TEXT_SELECTION}
                  value={draft.name}
                  onChangeText={draft.setName}
                  placeholder={CUSTOM_VOICE_NAME_LABEL}
                  placeholderTextColor={theme.text.defaultTertiary}
                  accessibilityLabel={CUSTOM_VOICE_NAME_LABEL}
                  maxLength={CUSTOM_VOICE_NAME_MAX_LENGTH}
                  editable={draft.nameEditable}
                  onFocus={handleNameFocus}
                  onBlur={handleNameBlur}
                  style={styles.input}
                />
              </View>
            </View>
            <SettingsRowGroup separatorInset={0}>
              <SettingsRow
                label={CUSTOM_VOICE_LANGUAGE_LABEL}
                value={draft.languageLabel}
                showChevron
                accessibilityLabel={readAloudLanguageAccessibilityLabel(
                  draft.languageLabel
                )}
                onPress={draft.openLanguageSheet}
                disabled={draft.creating}
              />
            </SettingsRowGroup>
            <View style={styles.section}>
              <SectionHeader title={CUSTOM_VOICE_SAMPLE_SECTION} />
              {renderSample()}
            </View>
            <SettingsRowGroup separatorInset={0}>
              <SettingsToggleRow
                label={CUSTOM_VOICE_CONSENT_LABEL}
                value={draft.consent}
                onValueChange={draft.setConsent}
              />
            </SettingsRowGroup>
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
            {draft.downloadNote && !draft.creating && (
              <Text
                style={styles.downloadNote}
                maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
                testID="custom-voice-download-note"
              >
                {draft.downloadNote}
              </Text>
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
    section: {
      gap: space.two,
    },
    downloadNote: {
      ...textStyles.bodySecondaryRegular,
      marginTop: -space.four,
      textAlign: 'center',
      color: theme.text.defaultTertiary,
    },
    inputCard: {
      borderRadius: radius.twenty,
      borderWidth: stroke.soft,
      borderColor: theme.border.group,
      backgroundColor: theme.bg.group,
      paddingHorizontal: space.four,
      paddingVertical: space.three,
    },
    inputCardFocused: {
      borderColor: theme.text.accent,
    },
    input: {
      padding: 0,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
      color: theme.text.primary,
    },
  });
