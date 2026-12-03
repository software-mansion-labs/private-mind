import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { ScoreBar } from './ScoreBar';
import { scoreColor } from './verdictColor';

interface Props {
  label: string;
  percent: number;
  valueText: string;
  secondary?: string;
  delta?: string;
  deltaPositive?: boolean;
  testID?: string;
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress?: () => void;
}

export const BarRow = ({
  label,
  percent,
  valueText,
  secondary,
  delta,
  deltaPositive,
  testID,
  accessibilityLabel,
  accessibilityHint,
  onPress,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const deltaColor =
    deltaPositive === false ? theme.text.error : theme.text.success;

  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && pressedOpacity]}
    >
      <View style={styles.top}>
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          numberOfLines={1}
          style={styles.label}
        >
          {label}
        </Text>
        <View style={styles.values}>
          {delta ? (
            <Text
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
              style={[styles.delta, { color: deltaColor }]}
            >
              {delta}
            </Text>
          ) : null}
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.value}
          >
            {valueText}
          </Text>
        </View>
      </View>
      <ScoreBar percent={percent} color={scoreColor(theme, percent)} />
      {secondary ? (
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.secondary}
        >
          {secondary}
        </Text>
      ) : null}
    </Pressable>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      gap: space.one,
      paddingVertical: space.one,
    },
    top: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: space.three,
    },
    label: {
      flex: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    values: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: space.two,
    },
    value: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    delta: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
    },
    secondary: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
  });
