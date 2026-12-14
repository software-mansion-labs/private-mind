import React, { useEffect, useRef } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Reanimated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme, withAlpha } from '../../../styles/colors';
import { READ_ALOUD_PLAYBACK_POLL_MS } from '../../../constants/read-aloud';
import { PILL_HEIGHT, toPercentWidth, type FillTone } from './pillPhases';

const SWEEP_BAND_WIDTH = 120;
const SWEEP_DURATION_MS = 1400;
const SWEEP_PEAK_ALPHA = 0.28;
const STILL_TINT_ALPHA = 0.1;
const FINISHED_FILL_OPACITY = 0.5;
const FILL_REVEAL_MS = 600;
const FILL_STEP_MAX_FRACTION = 0.05;

const FILL_REVEAL = {
  transitionProperty: 'width',
  transitionDuration: FILL_REVEAL_MS,
  transitionTimingFunction: 'ease-out',
} as const;
const FILL_STEP = {
  transitionProperty: 'width',
  transitionDuration: READ_ALOUD_PLAYBACK_POLL_MS,
  transitionTimingFunction: 'linear',
} as const;
const FILL_JUMP = { transitionProperty: 'none' } as const;

const fillTransitionOf = (from: number, to: number, reducedMotion: boolean) => {
  if (reducedMotion || to < from) return FILL_JUMP;
  return to - from > FILL_STEP_MAX_FRACTION ? FILL_REVEAL : FILL_STEP;
};

interface Props {
  fillFraction: number;
  fillTone: FillTone;
  sweeping: boolean;
}

export default function PillProgressTrack({
  fillFraction,
  fillTone,
  sweeping,
}: Props) {
  const { styles, theme } = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();
  const animatesSweep = sweeping && !reducedMotion;
  const trackWidth = useSharedValue(0);
  const sweep = useSharedValue(0);
  const shownFill = useRef(fillFraction);
  const fillTransition = fillTransitionOf(
    shownFill.current,
    fillFraction,
    reducedMotion
  );

  useEffect(() => {
    shownFill.current = fillFraction;
  }, [fillFraction]);

  useEffect(() => {
    cancelAnimation(sweep);
    sweep.set(0);
    if (!animatesSweep) return;
    sweep.set(
      withRepeat(
        withTiming(1, { duration: SWEEP_DURATION_MS, easing: Easing.linear }),
        -1,
        false
      )
    );
  }, [animatesSweep, sweep]);

  const sweepStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(
          sweep.get(),
          [0, 1],
          [-SWEEP_BAND_WIDTH, trackWidth.get()]
        ),
      },
    ],
  }));

  const handleTrackLayout = (event: LayoutChangeEvent) =>
    trackWidth.set(event.nativeEvent.layout.width);

  const fillToneStyles: Record<FillTone, typeof styles.fillAccent> = {
    accent: styles.fillAccent,
    neutral: styles.fillNeutral,
    finished: styles.fillFinished,
  };
  const sweepColors: [string, string, string] = [
    withAlpha(theme.text.accent, 0),
    withAlpha(theme.text.accent, SWEEP_PEAK_ALPHA),
    withAlpha(theme.text.accent, 0),
  ];

  return (
    <View
      pointerEvents="none"
      style={styles.track}
      onLayout={handleTrackLayout}
      testID="read-aloud-control-track"
    >
      <Reanimated.View
        style={[
          styles.fill,
          fillToneStyles[fillTone],
          { width: toPercentWidth(fillFraction) },
          fillTransition,
        ]}
        testID="read-aloud-control-fill"
      />
      {animatesSweep && (
        <Reanimated.View
          style={[styles.sweep, sweepStyle]}
          testID="read-aloud-control-sweep"
        >
          <LinearGradient
            colors={sweepColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </Reanimated.View>
      )}
      {sweeping && reducedMotion && (
        <View style={styles.stillTint} testID="read-aloud-control-still-tint" />
      )}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    track: {
      ...StyleSheet.absoluteFill,
      borderRadius: PILL_HEIGHT / 2,
      borderCurve: 'continuous',
      overflow: 'hidden',
    },
    fill: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
    },
    fillAccent: {
      backgroundColor: theme.bg.progressFill,
    },
    fillNeutral: {
      backgroundColor: theme.bg.progressFillPaused,
    },
    fillFinished: {
      backgroundColor: theme.bg.progressFill,
      opacity: FINISHED_FILL_OPACITY,
    },
    sweep: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      width: SWEEP_BAND_WIDTH,
    },
    stillTint: {
      ...StyleSheet.absoluteFill,
      backgroundColor: withAlpha(theme.text.accent, STILL_TINT_ALPHA),
    },
  });
