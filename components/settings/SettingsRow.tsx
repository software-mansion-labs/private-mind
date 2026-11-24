import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { Pressable } from 'react-native-gesture-handler';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { radius, space } from '../../constants/design-system';
import { DIMMED_OPACITY, pressedOpacity } from '../../styles/pressable';

interface Props {
  label: string;
  icon?: React.ReactNode;
  onPress: () => void;
  destructive?: boolean;
  detail?: string;
  disabled?: boolean;
  selected?: boolean;
  expanded?: boolean;
  accessibilityLabel?: string;
}

export const SettingsRow = ({
  label,
  icon,
  onPress,
  destructive,
  detail,
  disabled = false,
  selected,
  expanded,
  accessibilityLabel,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected, expanded }}
      style={({ pressed }) => [
        styles.card,
        disabled && styles.disabled,
        pressed && pressedOpacity,
      ]}
    >
      {icon}
      <Text
        numberOfLines={1}
        style={[styles.label, destructive && styles.destructive]}
      >
        {label}
      </Text>
      {!!detail && <Text style={styles.detail}>{detail}</Text>}
    </Pressable>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.softTertiary,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
    },
    label: {
      flex: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    destructive: {
      color: theme.text.error,
    },
    disabled: {
      opacity: DIMMED_OPACITY,
    },
    detail: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
  });
