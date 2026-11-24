import React, { useCallback, useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import type { ReverbLanguage } from 'react-native-executorch';
import Toast from 'react-native-toast-message';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../components/GlassScreenHeader';
import { ReadAloudVoiceRow } from '../../components/settings/ReadAloudVoiceRow';
import { SettingsSection } from '../../components/settings/SettingsSection';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { useConfirm } from '../../hooks/useConfirm';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useCustomVoiceStore } from '../../store/customVoiceStore';
import { useReadAloudStore } from '../../store/readAloudStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useReadAloudVoicesLanguageStore } from '../../store/readAloudVoicesLanguageStore';
import type { CustomVoiceInfo } from '../../utils/customVoiceFormat';
import {
  chosenVoiceKey,
  customVoiceKey,
  presetVoiceLabel,
  presetVoicesFor,
  readAloudLanguageLabel,
} from '../../utils/readAloudVoices';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';
import {
  READ_ALOUD_PREVIEW_SLOT,
  READ_ALOUD_LANGUAGE_NAMES,
} from '../../constants/read-aloud';

interface LanguageVoicesProps {
  language: ReverbLanguage;
  onDeleteVoice: (voice: CustomVoiceInfo) => void;
}

const LanguageVoices = ({ language, onDeleteVoice }: LanguageVoicesProps) => {
  const allCustomVoices = useCustomVoiceStore((state) => state.voices);
  const customVoices = useMemo(
    () => allCustomVoices.filter((voice) => voice.language === language),
    [allCustomVoices, language]
  );
  const choices = useSettingsStore((state) => state.readAloudVoices);
  const setReadAloudVoice = useSettingsStore(
    (state) => state.setReadAloudVoice
  );
  const selectedKey = chosenVoiceKey(language, choices);

  return (
    <SettingsSection title={`${READ_ALOUD_LANGUAGE_NAMES[language]} voices`}>
      {presetVoicesFor(language).map((voice) => (
        <ReadAloudVoiceRow
          key={voice}
          language={language}
          voice={voice}
          label={presetVoiceLabel(voice)}
          selected={voice === selectedKey}
          onSelect={() => setReadAloudVoice(language, voice)}
        />
      ))}
      {customVoices.map((voice) => (
        <ReadAloudVoiceRow
          key={voice.id}
          language={language}
          voice={customVoiceKey(voice.id)}
          label={voice.name}
          selected={customVoiceKey(voice.id) === selectedKey}
          onSelect={() => setReadAloudVoice(language, customVoiceKey(voice.id))}
          onDelete={() => onDeleteVoice(voice)}
        />
      ))}
    </SettingsSection>
  );
};

export default function ReadAloudVoicesScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight();
  const { styles } = useThemedStyles(createStyles, headerHeight);

  const language = useReadAloudVoicesLanguageStore((state) => state.language);
  const { confirm, ConfirmElement } = useConfirm();
  const refreshVoices = useCustomVoiceStore((state) => state.refresh);
  const removeVoice = useCustomVoiceStore((state) => state.remove);

  useEffect(() => {
    refreshVoices();
  }, [refreshVoices]);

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

  const handleCreateVoice = useCallback(
    () => router.push('/read-aloud-custom-voice'),
    [router]
  );

  useEffect(
    () => () => {
      useReadAloudStore.getState().stop();
    },
    []
  );

  const handleOpenLanguage = useCallback(
    () => router.push('/read-aloud-language'),
    [router]
  );

  const handleBack = useCallback(() => router.back(), [router]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <SettingsSection title="Language">
          <SettingsRow
            label={readAloudLanguageLabel(language)}
            detail="Change"
            onPress={handleOpenLanguage}
          />
        </SettingsSection>
        <LanguageVoices
          key={language}
          language={language}
          onDeleteVoice={handleDeleteVoice}
        />
        <SettingsSection title="Your voice (experimental)">
          <SettingsRow
            label="Create a voice from your own recording"
            onPress={handleCreateVoice}
          />
        </SettingsSection>
      </ScrollView>
      <GlassScreenHeader title="Voices" onBack={handleBack} />
      {ConfirmElement}
    </View>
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
  });
