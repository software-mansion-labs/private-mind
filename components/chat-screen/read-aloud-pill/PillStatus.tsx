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
  detail?: string | null;
  kind: StatusKind;
}

export default function PillStatus({ text, detail = null, kind }: Props) {
  const { styles } = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();
  const width = useSharedValue(UNMEASURED);
  const isClock = kind === 'clock';
  const measuredText = isClock ? widestDigitsOf(text) : text;
  const measuredDetail = detail && widestDigitsOf(detail);
  const textStyle = isClock ? styles.clock : styles.word;
  const crossfadeKey = isClock ? kind : text;

  const renderLine = (
    lineText: string,
    lineDetail: string | null,
    testIDs: { text?: string; detail?: string }
  ) => (
    <>
      <Text
        style={textStyle}
        numberOfLines={1}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        testID={testIDs.text}
      >
        {lineText}
      </Text>
      {lineDetail ? (
        <Text
          style={styles.detail}
          numberOfLines={1}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          testID={testIDs.detail}
        >
          {lineDetail}
        </Text>
      ) : null}
    </>
  );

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
        <View style={styles.line} onLayout={handleMeasure}>
          {renderLine(measuredText, measuredDetail, {})}
        </View>
      </View>
      <View style={styles.textRoom}>
        <Reanimated.View
          key={crossfadeKey}
          entering={FadeIn.duration(PILL_CROSSFADE_MS)}
          exiting={FadeOut.duration(PILL_CROSSFADE_MS)}
          style={styles.line}
        >
          {renderLine(text, detail, {
            text: 'read-aloud-control-status',
            detail: 'read-aloud-control-status-detail',
          })}
        </Reanimated.View>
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
    line: {
      flexShrink: 0,
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: space.three,
      paddingHorizontal: space.two,
    },
    word: {
      flexShrink: 0,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    clock: {
      flexShrink: 0,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      fontVariant: ['tabular-nums'],
      color: theme.text.primary,
    },
    detail: {
      flexShrink: 0,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      fontVariant: ['tabular-nums'],
      color: theme.text.defaultTertiary,
    },
  });
