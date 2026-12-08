import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { isDarkTheme, type Theme } from '../../../styles/colors';
import { ACTIVITY_PALETTES } from './activityPalettes';

const DOT_SHARE = 0.45;
const DIM_OPACITY = 0.35;
const PULSE_MS = 700;

interface Props {
  size: number;
  testID?: string;
}

const ActivityFallback = ({ size, testID }: Props) => {
  const { styles } = useThemedStyles(createStyles, size);
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      opacity.set(1);
      return;
    }
    opacity.set(DIM_OPACITY);
    opacity.set(
      withRepeat(
        withTiming(1, {
          duration: PULSE_MS,
          easing: Easing.inOut(Easing.quad),
        }),
        -1,
        true
      )
    );
    return () => cancelAnimation(opacity);
  }, [opacity, reducedMotion]);

  const pulseStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <View style={styles.frame} pointerEvents="none" testID={testID}>
      <Reanimated.View
        style={[styles.dot, pulseStyle]}
        testID="activity-fallback"
      />
    </View>
  );
};

export default ActivityFallback;

const createStyles = (theme: Theme, size: number) => {
  const [r, g, b] =
    ACTIVITY_PALETTES[isDarkTheme(theme) ? 'dark' : 'light'].front;
  const diameter = Math.round(size * DOT_SHARE);
  return StyleSheet.create({
    frame: {
      width: size,
      height: size,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dot: {
      width: diameter,
      height: diameter,
      borderRadius: diameter / 2,
      backgroundColor: `rgb(${r}, ${g}, ${b})`,
    },
  });
};
