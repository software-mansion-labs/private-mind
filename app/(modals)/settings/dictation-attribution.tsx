import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import SwmAttributionContent from '../../../components/model-hub/SwmAttributionContent';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import {
  DICTATION_MODEL_NAME,
  DICTATION_MODEL_PROVIDER,
} from '../../../constants/dictation-languages';
import { dictationModelPageUrl } from '../../../utils/sttModelFiles';
import { Theme } from '../../../styles/colors';

export default function DictationAttributionScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles);

  const handleBack = () => router.back();

  return (
    <View style={styles.container}>
      <SwmAttributionContent
        data={{
          family: DICTATION_MODEL_NAME,
          provider: DICTATION_MODEL_PROVIDER,
          role: 'prepared',
          modelUrl: dictationModelPageUrl(),
        }}
        topInset={headerHeight}
      />
      <GlassScreenHeader
        title={DICTATION_MODEL_NAME}
        onBack={handleBack}
        sheet
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
  });
