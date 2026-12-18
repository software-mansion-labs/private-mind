import React, { memo, useRef } from 'react';
import { View, Text, StyleSheet, type ViewInstance } from 'react-native';
import { Pressable } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import {
  DRAWER_CHAT_ROW_MIN_HEIGHT,
  DRAWER_ITEM_INSET,
} from '../../constants/drawer-layout';
import { useDimmedStyle } from '../../hooks/useDimmedStyle';
import { radius, space } from '../../constants/design-system';
import { EXTENDED_TEXT_MAX_SCALE } from '../../constants/font-scale';

const CHAT_LABEL_FONT_SIZE = 15;
const LABEL_MAX_LINES = { nav: 2, chat: 1 } as const;
const LOOKS_DISABLED = { disabled: true } as const;

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Props {
  label: string;
  active?: boolean;
  onPress: () => void;
  onLongPress?: (rect: WindowRect) => void;
  highlighted?: boolean;
  icon?: React.ReactNode;
  testID?: string;
  hugContent?: boolean;
  dimmed?: boolean;
  variant?: 'nav' | 'chat';
}

export const DrawerItem = memo(
  ({
    label,
    active = false,
    onPress,
    onLongPress,
    highlighted,
    icon,
    testID,
    hugContent,
    dimmed = false,
    variant = 'nav',
  }: Props) => {
    const { styles } = useThemedStyles(createStyles);
    const dimmedStyle = useDimmedStyle(dimmed);
    const rowRef = useRef<ViewInstance>(null);

    const handleLongPress = onLongPress
      ? () =>
          rowRef.current?.measureInWindow((x, y, width, height) =>
            onLongPress({ x, y, width, height })
          )
      : undefined;

    return (
      <View ref={rowRef} collapsable={false}>
        <Pressable
          onPress={onPress}
          onLongPress={handleLongPress}
          testID={testID}
          accessibilityState={dimmed ? LOOKS_DISABLED : undefined}
          style={({ pressed }) => [
            styles.item,
            (active || highlighted || pressed) && styles.activeBackground,
          ]}
        >
          <Animated.View style={[styles.content, dimmedStyle]}>
            {icon}
            <Text
              numberOfLines={LABEL_MAX_LINES[variant]}
              maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
              style={[
                styles.label,
                variant === 'chat' && styles.chatLabel,
                variant === 'chat' && active && styles.chatLabelActive,
                hugContent && styles.labelHug,
              ]}
            >
              {label}
            </Text>
          </Animated.View>
        </Pressable>
      </View>
    );
  }
);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    item: {
      minHeight: DRAWER_CHAT_ROW_MIN_HEIGHT,
      justifyContent: 'center',
      paddingVertical: space.two,
      paddingHorizontal: DRAWER_ITEM_INSET,
      borderRadius: radius.full,
    },
    activeBackground: {
      backgroundColor: theme.bg.drawerItemActive,
    },
    content: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
    },
    label: {
      fontSize: fontSizes.md,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
      flex: 1,
    },
    chatLabel: {
      fontSize: CHAT_LABEL_FONT_SIZE,
      lineHeight: lineHeights.sm,
    },
    chatLabelActive: {
      fontFamily: fontFamily.bold,
    },
    labelHug: {
      flex: 0,
    },
  });
