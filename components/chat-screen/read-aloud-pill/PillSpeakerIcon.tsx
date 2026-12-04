import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Reanimated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme } from '../../../styles/colors';
import VolumeIcon from '../../../assets/icons/volume.svg';

const SPEAKER_ICON_SIZE = 20;
const REST_OPACITY = 1;
const DIM_OPACITY = 0.35;
const PULSE_HALF_MS = 450;
const SETTLE_MS = 200;
const pulseTiming = (toValue: number) =>
  withTiming(toValue, {
    duration: PULSE_HALF_MS,
    easing: Easing.inOut(Easing.sin),
  });

interface Props {
  pulsing: boolean;
}

export default function PillSpeakerIcon({ pulsing }: Props) {
  const { styles } = useThemedStyles(createStyles);
  const opacity = useSharedValue(REST_OPACITY);

  useEffect(() => {
    cancelAnimation(opacity);
    opacity.set(
      pulsing
        ? withRepeat(
            withSequence(pulseTiming(DIM_OPACITY), pulseTiming(REST_OPACITY)),
            -1
          )
        : withTiming(REST_OPACITY, { duration: SETTLE_MS })
    );
  }, [pulsing, opacity]);

  const pulseStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Reanimated.View style={pulseStyle} testID="read-aloud-control-speaker">
      <VolumeIcon
        width={SPEAKER_ICON_SIZE}
        height={SPEAKER_ICON_SIZE}
        style={styles.icon}
      />
    </Reanimated.View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    icon: {
      color: theme.text.primary,
    },
  });
