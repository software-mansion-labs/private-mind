import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Theme } from '../styles/colors';
import { useThemedStyles } from '../hooks/useThemedStyles';

interface TextInputBorderProps {
  active: boolean;
  error?: boolean;
  borderRadius?: number;
}

const INPUT_BORDER_RADIUS = 12;

/**
 * Place inside a view wrapping a text input - it'll match dimensions of its parent.
 */
const TextInputBorder: React.FC<TextInputBorderProps> = ({
  active,
  error = false,
  borderRadius = INPUT_BORDER_RADIUS,
}) => {
  const { styles } = useThemedStyles(createStyles, borderRadius);

  const showActive = active && !error;
  const activeOpacity = useSharedValue(showActive ? 1 : 0);
  const errorOpacity = useSharedValue(error ? 1 : 0);

  useEffect(() => {
    activeOpacity.set(withTiming(showActive ? 1 : 0, { duration: 180 }));
  }, [showActive, activeOpacity]);

  useEffect(() => {
    errorOpacity.set(withTiming(error ? 1 : 0, { duration: 180 }));
  }, [error, errorOpacity]);

  const activeStyle = useAnimatedStyle(() => ({
    opacity: activeOpacity.get(),
  }));
  const errorStyle = useAnimatedStyle(() => ({
    opacity: errorOpacity.get(),
  }));

  return (
    <>
      <View style={[styles.common, styles.inactive]} />
      <Animated.View style={[styles.common, styles.active, activeStyle]} />
      <Animated.View style={[styles.common, styles.errorBorder, errorStyle]} />
    </>
  );
};

export default TextInputBorder;

const createStyles = (theme: Theme, borderRadius: number) =>
  StyleSheet.create({
    common: {
      borderRadius,
      pointerEvents: 'none',
      ...StyleSheet.absoluteFill,
    },
    inactive: {
      borderWidth: 1,
      borderColor: theme.border.soft,
    },
    active: {
      borderWidth: 2,
      borderColor: theme.bg.strongPrimary,
    },
    errorBorder: {
      borderWidth: 2,
      borderColor: theme.text.error,
    },
  });
