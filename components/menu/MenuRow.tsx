import React, { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
} from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { SvgComponent } from '../../utils/SvgComponent';
import { dimmedOpacity, pressedOpacity } from '../../styles/pressable';

export const MENU_ROW = {
  regular: {
    height: 44,
    paddingHorizontal: space.two,
    gap: space.three,
    iconSlot: 28,
    icon: 17,
  },
  compact: {
    height: 42,
    paddingHorizontal: space.three,
    gap: space.twoHalf,
    icon: 16,
  },
} as const;

export type MenuRowVariant = keyof typeof MENU_ROW;

interface Props {
  label: string;
  icon: SvgComponent;
  onPress?: () => void;
  variant?: MenuRowVariant;
  destructive?: boolean;
  dimmed?: boolean;
  busy?: boolean;
  checked?: boolean;
  trailing?: ReactNode;
  pressRetentionOffset?: PressableProps['pressRetentionOffset'];
  accessibilityLabel?: string;
  testID?: string;
}

const MenuRow = ({
  label,
  icon: Icon,
  onPress,
  variant = 'regular',
  destructive = false,
  dimmed = false,
  busy = false,
  checked,
  trailing,
  pressRetentionOffset,
  accessibilityLabel,
  testID,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles, variant);
  const color = destructive
    ? theme.text.error
    : variant === 'compact'
      ? theme.text.onChatBar
      : theme.text.primary;
  const size = MENU_ROW[variant].icon;
  const isSwitch = checked !== undefined;

  return (
    <Pressable
      accessibilityRole={isSwitch ? 'switch' : 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: dimmed, checked }}
      testID={testID}
      onPress={onPress}
      pressRetentionOffset={pressRetentionOffset}
      style={({ pressed }) => [
        styles.row,
        dimmed && dimmedOpacity,
        pressed && pressedOpacity,
      ]}
    >
      {variant === 'regular' ? (
        <View style={styles.iconSlot}>
          {busy ? (
            <ActivityIndicator color={color} />
          ) : (
            <Icon width={size} height={size} style={{ color }} />
          )}
        </View>
      ) : (
        <Icon width={size} height={size} style={{ color }} />
      )}
      <Text
        numberOfLines={1}
        style={[styles.label, { color }]}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      >
        {label}
      </Text>
      {trailing ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {trailing}
        </View>
      ) : null}
    </Pressable>
  );
};

export default MenuRow;

const createStyles = (theme: Theme, variant: MenuRowVariant) => {
  const spec = MENU_ROW[variant];
  return StyleSheet.create({
    row: {
      height: spec.height,
      paddingHorizontal: spec.paddingHorizontal,
      gap: spec.gap,
      flexDirection: 'row',
      alignItems: 'center',
    },
    iconSlot: {
      width: MENU_ROW.regular.iconSlot,
      height: MENU_ROW.regular.iconSlot,
      alignItems: 'center',
      justifyContent: 'center',
    },
    label: {
      flexGrow: 1,
      flexShrink: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      lineHeight: lineHeights.sm,
    },
  });
};
