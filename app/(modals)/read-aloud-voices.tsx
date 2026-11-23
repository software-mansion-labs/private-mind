import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import SearchField from '../../components/SearchField';
import { useConfirm } from '../../hooks/useConfirm';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useCustomVoiceStore } from '../../store/customVoiceStore';
import { useReadAloudStore } from '../../store/readAloudStore';
import { useSettingsStore } from '../../store/settingsStore';
import type { CustomVoiceInfo } from '../../utils/customVoiceFormat';
import {
  chosenVoiceKey,
  customVoiceKey,
  presetVoiceLabel,
  presetVoicesFor,
  readAloudLanguagesMatching,
} from '../../utils/readAloudVoices';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { space } from '../../constants/design-system';
import {
  READ_ALOUD_PREVIEW_SLOT,
  READ_ALOUD_LANGUAGE_NAMES,
  READ_ALOUD_LANGUAGE_NATIVE_NAMES,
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

const DEFAULT_VOICES_LANGUAGE: ReverbLanguage = 'en';

const languageLabel = (language: ReverbLanguage): string => {
  const english = READ_ALOUD_LANGUAGE_NAMES[language];
  const native = READ_ALOUD_LANGUAGE_NATIVE_NAMES[language];
  return english === native ? english : `${english} · ${native}`;
};

interface LanguageSelectProps {
  language: ReverbLanguage;
  onSelect: (language: ReverbLanguage) => void;
}

const LanguageSelect = ({ language, onSelect }: LanguageSelectProps) => {
  const { styles } = useThemedStyles(createLanguageSelectStyles);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const matches = useMemo(() => readAloudLanguagesMatching(query), [query]);

  const handleToggle = () => setOpen((wasOpen) => !wasOpen);

  const handleSelect = (next: ReverbLanguage) => {
    onSelect(next);
    setQuery('');
    setOpen(false);
  };

  return (
    <SettingsSection title="Language">
      <SettingsRow
        label={languageLabel(language)}
        detail={open ? 'Close' : 'Change'}
        expanded={open}
        onPress={handleToggle}
      />
      {open && (
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder="Search language"
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel="Search language"
          testID="read-aloud-language-search"
        />
      )}
      {open &&
        matches.map((match) => (
          <SettingsRow
            key={match}
            label={languageLabel(match)}
            detail={match === language ? 'Selected' : undefined}
            selected={match === language}
            onPress={() => handleSelect(match)}
          />
        ))}
      {open && matches.length === 0 && (
        <Text style={styles.empty} testID="read-aloud-no-language">
          No language found
        </Text>
      )}
    </SettingsSection>
  );
};

export default function ReadAloudVoicesScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight();
  const { styles } = useThemedStyles(createStyles, headerHeight);

  const [language, setLanguage] = useState(DEFAULT_VOICES_LANGUAGE);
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

  const handleSelectLanguage = useCallback((next: ReverbLanguage) => {
    if (useReadAloudStore.getState().messageId === READ_ALOUD_PREVIEW_SLOT) {
      useReadAloudStore.getState().stop();
    }
    setLanguage(next);
  }, []);

  const handleBack = useCallback(() => router.back(), [router]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <LanguageSelect language={language} onSelect={handleSelectLanguage} />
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

const createLanguageSelectStyles = (theme: Theme) =>
  StyleSheet.create({
    empty: {
      paddingHorizontal: space.three,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultTertiary,
    },
  });
