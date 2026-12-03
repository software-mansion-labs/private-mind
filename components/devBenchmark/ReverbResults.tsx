import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import {
  formatRealTimeFactor,
  reverbSummaryLine,
} from '../../utils/devBenchmark/report';
import type {
  ReverbResult,
  ReverbTextResult,
} from '../../utils/devBenchmark/types';

interface Props {
  reverb: ReverbResult;
}

const textLine = (text: ReverbTextResult): string =>
  text.error
    ? `${text.id}: ${text.error}`
    : `${text.id}: RTF ${formatRealTimeFactor(text.realTimeFactor)}`;

export const ReverbResults = ({ reverb }: Props) => {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Read aloud (Reverb)</Text>
      <Text style={styles.line}>
        With {reverb.chatModel ?? 'no chat model'} loaded
      </Text>
      <Text style={styles.line}>{reverbSummaryLine(reverb)}</Text>
      {reverb.texts.map((text) => (
        <Text key={text.id} style={styles.detail}>
          {textLine(text)}
        </Text>
      ))}
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      gap: 4,
      paddingVertical: 10,
    },
    title: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    line: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    detail: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
  });
