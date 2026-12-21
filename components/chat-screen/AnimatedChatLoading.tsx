import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import ActivityAnimation from './activity/ActivityAnimation';

const BUILD_SIZE = 20;

const AnimatedChatLoading = ({ label = 'Generating…' }: { label?: string }) => {
  const { styles } = useThemedStyles(createStyles);

  const opacity = useSharedValue(0.4);

  useEffect(() => {
    opacity.set(
      withRepeat(
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }),
        -1,
        true
      )
    );
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  return (
    <View style={styles.row}>
      <ActivityAnimation
        kind="build"
        size={BUILD_SIZE}
        testID="generating-indicator"
      />
      <Animated.Text style={[styles.label, animatedStyle]}>
        {label}
      </Animated.Text>
    </View>
  );
};

export default AnimatedChatLoading;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    label: {
      fontSize: fontSizes.xs,
      fontFamily: fontFamily.medium,
      color: theme.text.defaultSecondary,
    },
  });
