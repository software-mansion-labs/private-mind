import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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

const ScreenErrorFallback = ({ error, retry }: ErrorBoundaryProps) => {
  const { styles } = useThemedStyles(createStyles);

  useEffect(() => {
    recordErrorReport(error, { source: 'screen-boundary', fatal: false });
  }, [error]);

  return (
    <View style={styles.container} testID="screen-error-fallback">
      <Text style={styles.title} accessibilityRole="header">
        {SCREEN_ERROR_TITLE}
      </Text>
      <Text style={styles.body}>{SCREEN_ERROR_BODY}</Text>
      <PrimaryButton
        text={SCREEN_ERROR_RETRY_LABEL}
        onPress={retry}
        accessibilityRole="button"
        style={styles.retry}
      />
    </View>
  );
};

export default ScreenErrorFallback;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: space.three,
      paddingHorizontal: space.six,
      backgroundColor: theme.bg.softPrimary,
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
