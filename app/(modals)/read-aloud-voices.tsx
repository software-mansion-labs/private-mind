import React, { useCallback, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import type { ReverbLanguage } from 'react-native-executorch';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../components/GlassScreenHeader';
import { ReadAloudVoiceRow } from '../../components/settings/ReadAloudVoiceRow';
import { SettingsSection } from '../../components/settings/SettingsSection';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useReadAloudStore } from '../../store/readAloudStore';
import { useSettingsStore } from '../../store/settingsStore';
import {
  chosenVoiceKey,
  presetVoiceLabel,
  presetVoicesFor,
} from '../../utils/readAloudVoices';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';
import {
  READ_ALOUD_LANGUAGES,
  READ_ALOUD_LANGUAGE_NAMES,
} from '../../constants/read-aloud';

interface LanguageVoicesProps {
  language: ReverbLanguage;
}

const LanguageVoices = ({ language }: LanguageVoicesProps) => {
  const choices = useSettingsStore((state) => state.readAloudVoices);
  const setReadAloudVoice = useSettingsStore(
    (state) => state.setReadAloudVoice
  );
  const selectedKey = chosenVoiceKey(language, choices);

  return (
    <SettingsSection title={READ_ALOUD_LANGUAGE_NAMES[language]}>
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
    </SettingsSection>
  );
};

export default function ReadAloudVoicesScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight();
  const { styles } = useThemedStyles(createStyles, headerHeight);

  useEffect(
    () => () => {
      useReadAloudStore.getState().stop();
    },
    []
  );

  const handleBack = useCallback(() => router.back(), [router]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {READ_ALOUD_LANGUAGES.map((language) => (
          <LanguageVoices key={language} language={language} />
        ))}
      </ScrollView>
      <GlassScreenHeader title="Voices" onBack={handleBack} />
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
      paddingTop: headerHeight + 24,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + 16,
    },
  });
