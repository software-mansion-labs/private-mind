import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { radius, space } from '../../constants/design-system';
import {
  formatRealTimeFactor,
  reverbSummaryLine,
} from '../../utils/devBenchmark/report';
import type {
  ReverbPhaseStatus,
  ReverbResult,
  ReverbTextResult,
  Verdict,
} from '../../utils/devBenchmark/types';
import { verdictColor } from './verdictColor';

interface Props {
  reverb: ReverbResult;
}

const REVERB_VERDICTS: Record<ReverbPhaseStatus, Verdict> = {
  ok: 'pass',
  running: 'warn',
  skipped: 'warn',
  error: 'fail',
};

const VERDICT_BAR_WIDTH = 4;

const textLine = (text: ReverbTextResult): string =>
  text.error
    ? `${text.id}: ${text.error}`
    : `${text.id}: RTF ${formatRealTimeFactor(text.realTimeFactor)}`;

export const ReverbResults = ({ reverb }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);

  return (
    <View testID="dev-benchmark-reverb" style={styles.container}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: verdictColor(
              theme,
              REVERB_VERDICTS[reverb.status]
            ),
          },
        ]}
      />
      <View style={styles.body}>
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
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      gap: space.three,
      borderRadius: radius.twelve,
      backgroundColor: theme.bg.group,
      overflow: 'hidden',
    },
    bar: {
      width: VERDICT_BAR_WIDTH,
    },
    body: {
      flex: 1,
      gap: space.one,
      paddingVertical: space.three,
      paddingRight: space.three,
    },
    title: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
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
