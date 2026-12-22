import React from 'react';
import {
  AccessibilityRole,
  Pressable,
  Text,
  StyleSheet,
  ViewStyle,
  TextStyle,
  GestureResponderEvent,
} from 'react-native';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../styles/fontStyles';
import { Theme } from '../styles/colors';
import { FULL_WIDTH_BUTTON_MAX_SCALE } from '../constants/font-scale';
import { DIMMED_OPACITY, pressedOpacity } from '../styles/pressable';
import { BUTTON_MAX_WIDTH, radius, space } from '../constants/design-system';

interface Props {
  text: string;
  onPress: (event: GestureResponderEvent) => void;
  icon?: React.ReactNode;
  disabled?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  accessibilityRole?: AccessibilityRole;
  accessibilityHint?: string;
}

const PrimaryButton = ({
  text,
  onPress,
  icon,
  disabled = false,
  style,
  textStyle,
  accessibilityRole,
  accessibilityHint,
}: Props) => {
  const { styles } = useThemedStyles(createStyles, disabled);

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.button, style, pressed && pressedOpacity]}
    >
      {icon}
      <Text
        style={[styles.text, textStyle]}
        maxFontSizeMultiplier={FULL_WIDTH_BUTTON_MAX_SCALE}
      >
        {text}
      </Text>
    </Pressable>
  );
};

export default PrimaryButton;

const createStyles = (theme: Theme, disabled: boolean) =>
  StyleSheet.create({
    button: {
      minHeight: 48,
      paddingVertical: space.one,
      width: '100%',
      maxWidth: BUTTON_MAX_WIDTH,
      alignSelf: 'center',
      borderRadius: radius.full,
      paddingHorizontal: space.twoHalf,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.bg.main,
      opacity: disabled ? DIMMED_OPACITY : 1,
      flexDirection: 'row',
      gap: space.half,
    },
    text: {
      flexShrink: 1,
      textAlign: 'center',
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.contrastPrimary,
    },
  });
