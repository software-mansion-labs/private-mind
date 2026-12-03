import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { heatmapOf } from '../../utils/devBenchmark/heatmap';
import { BenchmarkFrame } from './BenchmarkFrame';
import { ModelMapPanel } from './ModelMapPanel';
import { useBenchmarkData } from './useBenchmarkData';

export const HeatmapScreen = () => {
  const { styles } = useThemedStyles(createStyles);
  const { run, loaded } = useBenchmarkData();

  return (
    <BenchmarkFrame title="Model map" back testID="dev-benchmark-heatmap">
      {run && loaded ? (
        <ModelMapPanel heatmap={heatmapOf(run)} problems={loaded.problems} />
      ) : (
        <Text style={styles.text}>No benchmark run yet.</Text>
      )}
    </BenchmarkFrame>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    text: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
