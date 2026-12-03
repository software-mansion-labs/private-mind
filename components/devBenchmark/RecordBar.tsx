import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { radius } from '../../constants/design-system';
import { withAlpha } from './verdictColor';

interface Props {
  percent: number;
  color: string;
  recordPercent?: number | null;
  previousPercent?: number | null;
}

const BAR_HEIGHT = 8;
const GHOST_HEIGHT = 3;
const GHOST_GAP = 2;
const MARKER_WIDTH = 2;
const MARKER_OVERHANG = 3;
const MARKER_OFFSET = 1;
const GHOST_ALPHA = 0.4;
const FULL_PERCENT = 100;

const clampPercent = (percent: number): number =>
  Math.min(FULL_PERCENT, Math.max(0, percent));

const widthOf = (percent: number): `${number}%` => `${clampPercent(percent)}%`;

export const RecordBar = ({
  percent,
  color,
  recordPercent,
  previousPercent,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const hasRecord = typeof recordPercent === 'number';
  const hasPrevious = typeof previousPercent === 'number';

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={styles.wrapper}
    >
      <View style={styles.track}>
        <View
          testID="dev-benchmark-bar-fill"
          style={[
            styles.fill,
            { width: widthOf(percent), backgroundColor: color },
          ]}
        />
      </View>
      {hasRecord && (
        <View
          testID="dev-benchmark-bar-record"
          style={[styles.marker, { left: widthOf(recordPercent) }]}
        />
      )}
      {hasPrevious && (
        <View style={styles.ghostTrack}>
          <View
            testID="dev-benchmark-bar-ghost"
            style={[
              styles.ghost,
              {
                width: widthOf(previousPercent),
                backgroundColor: withAlpha(color, GHOST_ALPHA),
              },
            ]}
          />
        </View>
      )}
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    wrapper: {
      gap: GHOST_GAP,
    },
    track: {
      height: BAR_HEIGHT,
      borderRadius: radius.full,
      overflow: 'hidden',
      backgroundColor: theme.bg.softSecondary,
    },
    fill: {
      height: '100%',
      borderRadius: radius.full,
    },
    marker: {
      position: 'absolute',
      top: -MARKER_OVERHANG,
      width: MARKER_WIDTH,
      height: BAR_HEIGHT + 2 * MARKER_OVERHANG,
      marginLeft: -MARKER_OFFSET,
      backgroundColor: theme.text.primary,
    },
    ghostTrack: {
      height: GHOST_HEIGHT,
    },
    ghost: {
      height: '100%',
      borderRadius: radius.full,
    },
  });
