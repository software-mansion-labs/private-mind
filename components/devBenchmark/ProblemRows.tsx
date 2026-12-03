import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import type { FailedTurn } from '../../utils/devBenchmark/report';
import type { ProblemItem } from '../../utils/devBenchmark/problems';
import { verdictColor } from './verdictColor';

interface Props {
  item: ProblemItem;
  oneLine?: boolean;
  onOpenTurn?: (turn: FailedTurn) => void;
}

const DOT_SIZE = 8;
const DOT_OFFSET = 6;

export const ProblemRow = ({ item, oneLine = false, onOpenTurn }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const text = oneLine ? item.short : item.text;
  const turn = item.turn;
  const handlePress = () => {
    if (turn && onOpenTurn) onOpenTurn(turn);
  };

  return (
    <Pressable
      accessibilityRole={turn ? 'button' : 'text'}
      accessibilityLabel={item.text}
      accessibilityHint={turn ? 'Opens the turn detail' : undefined}
      disabled={!turn || !onOpenTurn}
      onPress={handlePress}
      style={({ pressed }) => [styles.row, pressed && pressedOpacity]}
    >
      <View
        style={[
          styles.dot,
          { backgroundColor: verdictColor(theme, item.severity) },
        ]}
      />
      <Text
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        numberOfLines={oneLine ? 1 : undefined}
        style={styles.text}
      >
        {text}
      </Text>
    </Pressable>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space.two,
      paddingVertical: space.one,
    },
    dot: {
      width: DOT_SIZE,
      height: DOT_SIZE,
      borderRadius: DOT_SIZE / 2,
      marginTop: DOT_OFFSET,
    },
    text: {
      flex: 1,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
  });
