import React, { useCallback, useMemo } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { Pressable } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { SvgComponent } from '../utils/SvgComponent';
import { PRESSED_OPACITY, dimmedOpacity } from '../styles/pressable';
import { radius, space, stroke } from '../constants/design-system';

export const CIRCLE_BUTTON_SIZE = 36;

interface Props {
  icon: SvgComponent;
  size?: number;
  backgroundColor: string;
  borderColor?: string;
  color: string;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  disabled?: boolean;
  dimmed?: boolean;
  busy?: boolean;
  testID?: string;
}

const CircleButton = ({
  icon: Icon,
  size = 20,
  backgroundColor,
  borderColor,
  color,
  onPress,
  onPressIn,
  onPressOut,
  disabled = false,
  dimmed = false,
  busy = false,
  testID,
}: Props) => {
  const styles = useMemo(
    () => createStyles(backgroundColor, borderColor),
    [backgroundColor, borderColor]
  );
  const pressed = useSharedValue(false);
  const pressedStyle = useAnimatedStyle(() => ({
    opacity: pressed.get() ? PRESSED_OPACITY : 1,
  }));
  const handlePressIn = useCallback(() => {
    pressed.set(true);
    onPressIn?.();
  }, [onPressIn, pressed]);
  const handlePressOut = useCallback(() => {
    pressed.set(false);
    onPressOut?.();
  }, [onPressOut, pressed]);

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      onPressIn={disabled ? undefined : handlePressIn}
      onPressOut={disabled ? undefined : handlePressOut}
      style={[(disabled || dimmed) && dimmedOpacity]}
      disabled={disabled}
      accessibilityState={{ disabled, busy }}
      testID={testID}
    >
      <Animated.View style={[styles.circle, pressedStyle]}>
        {busy ? (
          <ActivityIndicator size="small" color={color} />
        ) : (
          <Icon width={size} height={size} color={color} />
        )}
      </Animated.View>
    </Pressable>
  );
};

export default CircleButton;

const createStyles = (backgroundColor: string, borderColor?: string) =>
  StyleSheet.create({
    circle: {
      width: CIRCLE_BUTTON_SIZE,
      height: CIRCLE_BUTTON_SIZE,
      padding: space.two,
      borderRadius: radius.eighteen,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor,
      ...(borderColor ? { borderWidth: stroke.soft, borderColor } : null),
    },
  });
