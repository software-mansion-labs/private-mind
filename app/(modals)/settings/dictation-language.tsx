import React, { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ScrollView } from 'react-native-gesture-handler';
import {
  BottomSheetModalProvider,
  type BottomSheetModal,
} from '@gorhom/bottom-sheet';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import DictationLanguageSheet from '../../../components/bottomSheets/DictationLanguageSheet';
import SwmAttributionCard from '../../../components/model-hub/SwmAttributionCard';
import { DictationStorageGroup } from '../../../components/settings/DictationStorageGroup';
import { SettingsRow } from '../../../components/settings/SettingsRow';
import SettingsRowGroup from '../../../components/settings/SettingsRowGroup';
import {
  DICTATION_LABEL,
  DICTATION_MODEL_PROVIDER,
} from '../../../constants/dictation-languages';
import { space } from '../../../constants/design-system';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { useSettingsStore } from '../../../store/settingsStore';
import { pickDictationLanguage } from '../../../utils/chooseDictationLanguage';
import {
  type DictationLanguagePreference,
  dictationPreferenceLabel,
} from '../../../utils/dictationLanguage';
import { Feedback } from '../../../utils/Feedback';
import { Theme } from '../../../styles/colors';

export default function DictationLanguageScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const preference = useSettingsStore((state) => state.dictationLanguage);
  const languageSheetRef = useRef<BottomSheetModal | null>(null);
  const languageLabel = dictationPreferenceLabel(preference);

  const handleBack = () => router.back();
  const handleOpenLanguage = () => languageSheetRef.current?.present();
  const handleOpenAttribution = () =>
    router.push('/settings/dictation-attribution');

  const handleSelectLanguage = async (next: DictationLanguagePreference) => {
    languageSheetRef.current?.dismiss();
    if (next === preference) return;
    if (await pickDictationLanguage(next)) Feedback.toggleOn();
  };

  return (
    <BottomSheetModalProvider>
      <View style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <SwmAttributionCard
            role="prepared"
            provider={DICTATION_MODEL_PROVIDER}
            onPress={handleOpenAttribution}
          />
          <SettingsRowGroup separatorInset={0}>
            <SettingsRow
              label="Language"
              value={languageLabel}
              accessibilityLabel={`Language, ${languageLabel}`}
              showChevron
              onPress={handleOpenLanguage}
              valueTestID="dictation-language-value"
              testID="dictation-language-row"
            />
          </SettingsRowGroup>
          <DictationStorageGroup />
        </ScrollView>
        <GlassScreenHeader title={DICTATION_LABEL} onBack={handleBack} sheet />
        <DictationLanguageSheet
          bottomSheetModalRef={languageSheetRef}
          onSelect={handleSelectLanguage}
        />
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
    content: {
      gap: space.six,
      paddingTop: headerHeight + space.six,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
    },
  });
