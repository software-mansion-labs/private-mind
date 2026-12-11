import React from 'react';
import {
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
import { FULL_WIDTH_BUTTON_MAX_SCALE } from '../constants/font-scale';

interface Props {
  text: string;
  onPress: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

const TextButton = ({
  text,
  onPress,
  disabled = false,
  style,
  textStyle,
}: Props) => {
  const { styles } = useThemedStyles(createStyles, disabled);

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.button, style, pressed && pressedOpacity]}
    >
      <Text
        style={[styles.text, textStyle]}
        maxFontSizeMultiplier={FULL_WIDTH_BUTTON_MAX_SCALE}
      >
        {text}
      </Text>
    </Pressable>
  );
};

export default TextButton;

const createStyles = (theme: Theme, disabled: boolean) =>
  StyleSheet.create({
    button: {
      minHeight: 40,
      paddingHorizontal: space.twoHalf,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: stroke.soft,
      borderRadius: radius.full,
      width: '100%',
      borderColor: theme.border.soft,
      backgroundColor: 'transparent',
      opacity: disabled ? DIMMED_OPACITY : 1,
    },
    text: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
  });
