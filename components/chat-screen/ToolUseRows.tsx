import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { space } from '../../constants/design-system';
import PuzzleIcon from '../../assets/icons/puzzle.svg';
import type { ToolUseStat, ToolUseStatus } from '../../database/chatRepository';
import { openSignInBrowser } from '../../utils/web/agent/signInPrompt';
import { hostname } from '../../utils/web/hostname';
import { signInCardTitle } from '../../constants/copy/websites';
import { pressedOpacity } from '../../styles/pressable';

const TOOL_ICON_SIZE = 14;

const STATUS_SUFFIX: Record<ToolUseStatus, string> = {
  'running': '…',
  'ok': '',
  'error': ' (failed)',
  'cancelled': ' (cancelled)',
  'sign-in': ' (needs sign-in)',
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
      {uses
        .filter((use) => use.signInUrl)
        .map((use) => (
          <Pressable
            key={`sign-in-${use.signInUrl}`}
            onPress={() => openSignInBrowser(use.signInUrl!)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.signIn, pressed && pressedOpacity]}
            testID="tool-use-sign-in"
          >
            <Text style={styles.signInLabel}>
              {signInCardTitle(hostname(use.signInUrl!))}
            </Text>
          </Pressable>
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
    signIn: {
      alignSelf: 'flex-start',
      borderRadius: 999,
      backgroundColor: theme.text.contrastPrimary,
      paddingHorizontal: space.three,
      paddingVertical: space.two,
    },
    signInLabel: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      lineHeight: lineHeights.sm,
      color: theme.bg.main,
    },
    text: {
      flexShrink: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.defaultSecondary,
    },
  });
