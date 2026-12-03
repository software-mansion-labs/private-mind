import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { shortDate, versionLabel } from '../../utils/devBenchmark/versionLabel';
import type { BenchmarkRun } from '../../utils/devBenchmark/types';

interface Props {
  run: BenchmarkRun;
}

export const VersionCaption = ({ run }: Props) => {
  const { styles } = useThemedStyles(createStyles);

  return (
    <Text
      testID="dev-benchmark-version-caption"
      maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      style={styles.caption}
    >
      {versionLabel(run.appVersion, run.build)} · {run.device.name} ·{' '}
      {shortDate(run.startedAt)}
    </Text>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    caption: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
  });
