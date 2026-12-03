import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import {
  problemCounts,
  problemCountsText,
  type ProblemItem,
} from '../../utils/devBenchmark/problems';
import { withAlpha } from './verdictColor';

interface Props {
  items: ProblemItem[];
  onOpen: () => void;
}

const TINT_ALPHA = 0.14;

export const ProblemsSummary = ({ items, onOpen }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const counts = problemCounts(items);
  if (items.length === 0) return null;

  const color = counts.errors > 0 ? theme.text.error : theme.text.warning;
  const text = problemCountsText(counts);

  return (
    <Pressable
      testID="dev-benchmark-problems"
      accessibilityRole="button"
      accessibilityLabel={`Problems: ${text}`}
      accessibilityHint="Opens the list of problems"
      onPress={onOpen}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: withAlpha(color, TINT_ALPHA) },
        pressed && pressedOpacity,
      ]}
    >
      <Text
        testID="dev-benchmark-problems-text"
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={[styles.text, { color }]}
      >
        {text}
      </Text>
      <Text
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={[styles.text, { color }]}
      >
        See ›
      </Text>
    </Pressable>
  );
};

const createStyles = () =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: space.three,
      minHeight: space.twelve,
      paddingHorizontal: space.four,
      borderRadius: radius.eighteen,
    },
    text: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
    },
  });
