import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { radius } from '../../constants/design-system';

interface Props {
  percent: number;
  color: string;
  height?: number;
}

const DEFAULT_BAR_HEIGHT = 8;
const FULL_PERCENT = 100;

const clampPercent = (percent: number): number =>
  Math.min(FULL_PERCENT, Math.max(0, percent));

export const ScoreBar = ({
  percent,
  color,
  height = DEFAULT_BAR_HEIGHT,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.track, { height }]}
    >
      <View
        style={[
          styles.fill,
          { width: `${clampPercent(percent)}%`, backgroundColor: color },
        ]}
      />
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    track: {
      borderRadius: radius.full,
      overflow: 'hidden',
      backgroundColor: theme.bg.softSecondary,
    },
    fill: {
      height: '100%',
      borderRadius: radius.full,
    },
  });
