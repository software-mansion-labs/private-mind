import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import SwmAttributionContent from '../../../components/model-hub/SwmAttributionContent';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import {
  READ_ALOUD_MODEL_NAME,
  READ_ALOUD_MODEL_PROVIDER,
} from '../../../constants/read-aloud';
import { readAloudModelPageUrl } from '../../../utils/read-aloud/readAloudModelFiles';
import { Theme } from '../../../styles/colors';

export default function ReadAloudAttributionScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles);

  const handleBack = () => router.back();

  return (
    <View style={styles.container}>
      <SwmAttributionContent
        data={{
          family: READ_ALOUD_MODEL_NAME,
          provider: READ_ALOUD_MODEL_PROVIDER,
          role: 'original',
          modelUrl: readAloudModelPageUrl(),
        }}
        topInset={headerHeight}
      />
      <GlassScreenHeader
        title={READ_ALOUD_MODEL_NAME}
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
