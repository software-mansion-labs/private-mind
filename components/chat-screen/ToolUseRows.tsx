import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { space } from '../../constants/design-system';
import PuzzleIcon from '../../assets/icons/puzzle.svg';
import type { ToolUseStat, ToolUseStatus } from '../../database/chatRepository';

const TOOL_ICON_SIZE = 14;

const STATUS_SUFFIX: Record<ToolUseStatus, string> = {
  running: '…',
  ok: '',
  error: ' (failed)',
  cancelled: ' (cancelled)',
};

type ToolUseRowsProps = {
  uses?: ToolUseStat[];
};

const describeUse = (use: ToolUseStat): string => {
  const argument = use.argument ? `: ${use.argument}` : '';
  return `${use.label}${argument}${STATUS_SUFFIX[use.status]}`;
};

export default function ToolUseRows({ uses }: ToolUseRowsProps) {
  const { styles } = useThemedStyles(createStyles);
  if (!uses?.length) return null;

  return (
    <View style={styles.container} testID="tool-use-rows">
      {uses.map((use, index) => (
        <View
          key={`${use.name}-${index}`}
          style={styles.row}
          accessibilityLabel={`Used tool ${use.name}. ${describeUse(use)}`}
        >
          <PuzzleIcon
            width={TOOL_ICON_SIZE}
            height={TOOL_ICON_SIZE}
            style={styles.icon}
          />
          <Text style={styles.text} numberOfLines={1}>
            {describeUse(use)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      gap: space.one,
      marginBottom: space.two,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: space.one,
      borderRadius: 12,
      backgroundColor: theme.bg.softSecondary,
      paddingHorizontal: space.twoHalf,
      paddingVertical: space.one,
      maxWidth: '100%',
    },
    icon: {
      color: theme.text.defaultSecondary,
    },
    text: {
      flexShrink: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.defaultSecondary,
    },
  });
