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
import { DIMMED_OPACITY, pressedOpacity } from '../styles/pressable';
import { radius, space, stroke } from '../constants/design-system';

interface Props {
  text: string;
  onPress: (event: GestureResponderEvent) => void;
  icon?: React.ReactNode;
  disabled?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

const SecondaryButton = ({
  text,
  onPress,
  icon,
  disabled = false,
  style,
  textStyle,
  accessibilityRole,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: Props) => {
  const { styles } = useThemedStyles(createStyles, disabled);

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.button, style, pressed && pressedOpacity]}
    >
      {icon}
      {!!text && <Text style={[styles.text, textStyle]}>{text}</Text>}
    </Pressable>
  );
};

export default SecondaryButton;

const createStyles = (theme: Theme, disabled: boolean) =>
  StyleSheet.create({
    button: {
      height: 48,
      paddingHorizontal: space.four,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: stroke.soft,
      borderRadius: radius.full,
      borderColor: theme.bg.strongPrimary,
      opacity: disabled ? DIMMED_OPACITY : 1,
      flexDirection: 'row',
      gap: space.half,
    },
    text: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
      lineHeight: 20,
    },
  });
