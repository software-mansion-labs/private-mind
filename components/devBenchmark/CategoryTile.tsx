import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { RecordBar } from './RecordBar';
import { scoreColor } from './verdictColor';

interface Props {
  title: string;
  percent: number;
  delta?: string;
  deltaPositive?: boolean;
  recordPercent?: number | null;
  previousPercent?: number | null;
  testID?: string;
  accessibilityLabel: string;
  onPress: () => void;
}

const TILE_MIN_HEIGHT = 116;
const TILE_TITLE_LINES = 2;

export const CategoryTile = ({
  title,
  percent,
  delta,
  deltaPositive,
  recordPercent,
  previousPercent,
  testID,
  accessibilityLabel,
  onPress,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const color = scoreColor(theme, percent);
  const deltaColor =
    deltaPositive === false ? theme.text.error : theme.text.success;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Opens the category"
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && pressedOpacity]}
    >
      <Text
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        numberOfLines={TILE_TITLE_LINES}
        style={styles.title}
      >
        {title}
      </Text>
      <View style={styles.valueRow}>
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={[styles.value, { color }]}
        >
          {percent}%
        </Text>
        {delta ? (
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={[styles.delta, { color: deltaColor }]}
          >
            {delta}
          </Text>
        ) : null}
      </View>
      <RecordBar
        percent={percent}
        color={color}
        recordPercent={recordPercent}
        previousPercent={previousPercent}
      />
    </Pressable>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    tile: {
      flex: 1,
      minHeight: TILE_MIN_HEIGHT,
      justifyContent: 'space-between',
      gap: space.two,
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    title: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    valueRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
    },
    value: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.xxl,
    },
    delta: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
    },
  });
