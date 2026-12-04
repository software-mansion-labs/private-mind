import React from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Reanimated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { CAPPED_TEXT_MAX_SCALE } from '../../../constants/font-scale';
import { space } from '../../../constants/design-system';
import { fontFamily, fontSizes } from '../../../styles/fontStyles';
import { Theme } from '../../../styles/colors';
import {
  PILL_CROSSFADE_MS,
  PILL_HEIGHT,
  PILL_RESIZE_MS,
  widestDigitsOf,
  type StatusKind,
} from './pillPhases';

const MEASURE_ROOM = 1000;
const UNMEASURED = -1;

interface Props {
  text: string;
  kind: StatusKind;
}

export default function PillStatus({ text, kind }: Props) {
  const { styles } = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();
  const width = useSharedValue(UNMEASURED);
  const isClock = kind === 'clock';
  const measuredText = isClock ? widestDigitsOf(text) : text;
  const textStyle = isClock ? styles.clock : styles.word;
  const crossfadeKey = isClock ? kind : text;

  const handleMeasure = (event: LayoutChangeEvent) => {
    const next = Math.ceil(event.nativeEvent.layout.width);
    if (width.get() === UNMEASURED || reducedMotion) {
      width.set(next);
      return;
    }
    width.set(
      withTiming(next, {
        duration: PILL_RESIZE_MS,
        easing: Easing.out(Easing.cubic),
      })
    );
  };

  const widthStyle = useAnimatedStyle(() => {
    const current = width.get();
    return current === UNMEASURED ? {} : { width: current };
  });

  return (
    <Reanimated.View
      style={[styles.slot, widthStyle]}
      testID="read-aloud-control-status-slot"
    >
      <View
        style={styles.measureRoom}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text
          style={textStyle}
          numberOfLines={1}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          onLayout={handleMeasure}
        >
          {measuredText}
        </Text>
      </View>
      <View style={styles.textRoom}>
        <Reanimated.Text
          key={crossfadeKey}
          entering={FadeIn.duration(PILL_CROSSFADE_MS)}
          exiting={FadeOut.duration(PILL_CROSSFADE_MS)}
          style={textStyle}
          numberOfLines={1}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          testID="read-aloud-control-status"
        >
          {text}
        </Reanimated.Text>
      </View>
    </Reanimated.View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    slot: {
      height: PILL_HEIGHT,
      flexShrink: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      overflow: 'hidden',
    },
    measureRoom: {
      position: 'absolute',
      width: MEASURE_ROOM,
      flexDirection: 'row',
      opacity: 0,
    },
    textRoom: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      width: MEASURE_ROOM,
      flexDirection: 'row',
      alignItems: 'center',
    },
    word: {
      flexShrink: 0,
      paddingHorizontal: space.two,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    clock: {
      flexShrink: 0,
      paddingHorizontal: space.two,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      fontVariant: ['tabular-nums'],
      color: theme.text.primary,
    },
  });
