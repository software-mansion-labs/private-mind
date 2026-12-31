import React, { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { lightTheme, Theme } from '../styles/colors';
import { SplashScreen } from 'expo-router';
import { markSplashFinished } from '../utils/splashState';
import Animated, {
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

function SplashScreenAnimation() {
  const { width, height } = useWindowDimensions();
  const { styles } = useThemedStyles(createStyles, width, height);

  const rippleProgress = useSharedValue(0);
  const [done, setDone] = useState(false);
  const finish = () => {
    setDone(true);
    markSplashFinished();
  };

  useEffect(() => {
    SplashScreen.hide();
    rippleProgress.set(
      withTiming(1, { duration: 800 }, () => {
        runOnJS(finish)();
      })
    );
  }, []);

  const rippleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: rippleProgress.get() }],
  }));

  if (done) {
    return null;
  }

  return (
    <Animated.View
      needsOffscreenAlphaCompositing
      style={styles.wrapper}
      exiting={FadeOut}
    >
      <Animated.Image
        source={require('../assets/icons/splash_icon.png')}
        style={styles.logo}
      />
      <Animated.View style={[styles.ripple, rippleStyle]} />
    </Animated.View>
  );
}

export default SplashScreenAnimation;

const splashColor = lightTheme.bg.main;
const createStyles = (theme: Theme, width: number, height: number) => {
  const diameter = Math.hypot(width, height);
  return StyleSheet.create({
    wrapper: {
      ...StyleSheet.absoluteFill,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: splashColor,
    },
    ripple: {
      width: diameter,
      height: diameter,
      borderRadius: diameter / 2,
      position: 'absolute',
      top: (height - diameter) / 2,
      left: (width - diameter) / 2,
      backgroundColor: theme.text.contrastPrimary,
    },
    logo: {
      width: 140,
      height: 140,
    },
  });
};
