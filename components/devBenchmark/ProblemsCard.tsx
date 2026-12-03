import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import type { ProblemItem } from '../../utils/devBenchmark/problems';
import { Card } from './Card';
import { ProblemRow } from './ProblemRows';

interface Props {
  items: ProblemItem[];
  onSeeAll: () => void;
}

export const PROBLEM_PREVIEW_COUNT = 3;

export const ProblemsCard = ({ items, onSeeAll }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  if (items.length === 0) return null;

  return (
    <Card testID="dev-benchmark-problems" title="Problems">
      {items.slice(0, PROBLEM_PREVIEW_COUNT).map((item) => (
        <ProblemRow key={item.key} item={item} oneLine />
      ))}
      <Pressable
        testID="dev-benchmark-problems-all"
        accessibilityRole="button"
        accessibilityLabel={`See all ${items.length} problems`}
        onPress={onSeeAll}
        style={({ pressed }) => pressed && pressedOpacity}
      >
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.seeAll}
        >
          See all ({items.length})
        </Text>
      </Pressable>
    </Card>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    seeAll: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.accent,
    },
  });
