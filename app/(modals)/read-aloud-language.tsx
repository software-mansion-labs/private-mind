import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import type { ReverbLanguage } from 'react-native-executorch';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../components/GlassScreenHeader';
import SearchField from '../../components/SearchField';
import { SettingsRow } from '../../components/settings/SettingsRow';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useReadAloudStore } from '../../store/readAloudStore';
import { useReadAloudVoicesLanguageStore } from '../../store/readAloudVoicesLanguageStore';
import {
  readAloudLanguageLabel,
  readAloudLanguagesMatching,
} from '../../utils/readAloudVoices';
import { READ_ALOUD_PREVIEW_SLOT } from '../../constants/read-aloud';
import { space } from '../../constants/design-system';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';

const stopVoicePreview = () => {
  const reading = useReadAloudStore.getState();
  if (reading.messageId === READ_ALOUD_PREVIEW_SLOT) reading.stop();
};

export default function ReadAloudLanguageScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight();
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const language = useReadAloudVoicesLanguageStore((state) => state.language);
  const setLanguage = useReadAloudVoicesLanguageStore(
    (state) => state.setLanguage
  );
  const [query, setQuery] = useState('');
  const matches = useMemo(() => readAloudLanguagesMatching(query), [query]);

  const handleBack = () => router.back();

  const renderLanguage = (match: ReverbLanguage) => {
    const handleSelect = () => {
      if (match !== language) {
        stopVoicePreview();
        setLanguage(match);
      }
      router.back();
    };
    return (
      <SettingsRow
        key={match}
        label={readAloudLanguageLabel(match)}
        selected={match === language}
        onPress={handleSelect}
      />
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder="Search language"
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel="Search language"
          testID="read-aloud-language-search"
        />
        <View style={styles.list}>{matches.map(renderLanguage)}</View>
        {matches.length === 0 && (
          <Text style={styles.empty} testID="read-aloud-no-language">
            No language found
          </Text>
        )}
      </ScrollView>
      <GlassScreenHeader title="Language" onBack={handleBack} />
    </View>
  );
}

const createStyles = (theme: Theme, headerHeight: number) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    content: {
      gap: space.four,
      paddingTop: headerHeight + space.four,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
    },
    list: {
      gap: space.two,
    },
    empty: {
      paddingHorizontal: space.three,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultTertiary,
    },
  });
