import React, { useEffect } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import PrimaryButton from './PrimaryButton';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { Theme } from '../styles/colors';
import { space, textStyles } from '../constants/design-system';
import {
  SCREEN_ERROR_BODY,
  SCREEN_ERROR_RETRY_LABEL,
  SCREEN_ERROR_TITLE,
} from '../constants/copy/error-report';
import { recordErrorReport } from '../utils/errorReports';
import { EXTENDED_TEXT_MAX_SCALE } from '../constants/font-scale';

const ScreenErrorFallback = ({ error, retry }: ErrorBoundaryProps) => {
  const { styles } = useThemedStyles(createStyles);

  useEffect(() => {
    recordErrorReport(error, { source: 'screen-boundary', fatal: false });
  }, [error]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      testID="screen-error-fallback"
    >
      <Text
        style={styles.title}
        accessibilityRole="header"
        maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
      >
        {SCREEN_ERROR_TITLE}
      </Text>
      <Text style={styles.body} maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}>
        {SCREEN_ERROR_BODY}
      </Text>
      <PrimaryButton
        text={SCREEN_ERROR_RETRY_LABEL}
        onPress={retry}
        accessibilityRole="button"
        style={styles.retry}
      />
    </ScrollView>
  );
};

export default ScreenErrorFallback;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    container: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: space.three,
      paddingHorizontal: space.six,
      paddingVertical: space.six,
    },
    title: {
      ...textStyles.titleH2,
      color: theme.text.primary,
      textAlign: 'center',
    },
    body: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultSecondary,
      textAlign: 'center',
    },
    retry: {
      marginTop: space.three,
    },
  });
