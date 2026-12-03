import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { gateScore, gateScoreLabel } from '../../utils/devBenchmark/score';
import type { BenchmarkRun } from '../../utils/devBenchmark/types';

interface Props {
  run: BenchmarkRun;
}

export const ScoreSummary = ({ run }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const score = useMemo(() => run.score ?? gateScore(run), [run]);
  const simulator = DeviceInfo.isEmulatorSync();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        PM Gate Score {gateScoreLabel(score, simulator)}
      </Text>
      <Text style={styles.line}>
        Quality {score.quality} · Performance {score.performance} · Stability{' '}
        {score.stability}
      </Text>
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
  });
