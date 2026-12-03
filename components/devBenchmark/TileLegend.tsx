import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';

const SWATCH_WIDTH = 14;
const SWATCH_HEIGHT = 6;
const MARKER_WIDTH = 2;
const MARKER_HEIGHT = 12;
const PREVIOUS_HEIGHT = 3;
const SWATCH_RADIUS = 3;

export const TileLegend = () => {
  const { styles } = useThemedStyles(createStyles);

  const renderItem = (swatchStyle: object, label: string) => (
    <View style={styles.item}>
      <View style={swatchStyle} />
      <Text maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE} style={styles.label}>
        {label}
      </Text>
    </View>
  );

  return (
    <View
      testID="dev-benchmark-legend"
      accessible
      accessibilityLabel="Bars: this run, record marker, previous run"
      style={styles.row}
    >
      {renderItem(styles.run, 'this run')}
      {renderItem(styles.record, 'record')}
      {renderItem(styles.previous, 'previous')}
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: space.four,
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.one,
    },
    label: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
    run: {
      width: SWATCH_WIDTH,
      height: SWATCH_HEIGHT,
      borderRadius: SWATCH_RADIUS,
      backgroundColor: theme.text.success,
    },
    record: {
      width: MARKER_WIDTH,
      height: MARKER_HEIGHT,
      backgroundColor: theme.text.primary,
    },
    previous: {
      width: SWATCH_WIDTH,
      height: PREVIOUS_HEIGHT,
      borderRadius: SWATCH_RADIUS,
      backgroundColor: theme.text.defaultTertiary,
    },
  });
