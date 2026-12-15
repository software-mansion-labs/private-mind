import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { space } from '../../../constants/design-system';
import { PILL_HEIGHT } from './pillPhases';

const ICON_SIZE = 20;
const VIEWBOX_SIZE = 24;
const WAVES_CENTER = 12;
const STROKE_WIDTH = 2;
const SEGMENT_WIDTH = 36;
const RESTING_WAVES_OPACITY = 0.35;
const WAVES_FADE_MS = 200;

const CONE =
  'M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5';
const NEAR_WAVE = 'M15 8a5 5 0 0 1 0 8';
const FAR_WAVE = 'M17.7 5a9 9 0 0 1 0 14';

export const SPEAKER_WAVES_CENTER = {
  x: space.three + (WAVES_CENTER / VIEWBOX_SIZE) * ICON_SIZE,
  y: PILL_HEIGHT / 2,
};

export type SpeakerWaves = 'still' | 'emitted' | 'resting';

const WAVES_OPACITY: Record<SpeakerWaves, number> = {
  still: 1,
  emitted: 0,
  resting: RESTING_WAVES_OPACITY,
};

interface Props {
  waves: SpeakerWaves;
}

export default function PillSpeaker({ waves }: Props) {
  const { styles, theme } = useThemedStyles(createStyles);
  const wavesOpacity = useSharedValue(WAVES_OPACITY[waves]);

  useEffect(() => {
    wavesOpacity.set(
      withTiming(WAVES_OPACITY[waves], { duration: WAVES_FADE_MS })
    );
  }, [waves, wavesOpacity]);

  const wavesStyle = useAnimatedStyle(() => ({
    opacity: wavesOpacity.get(),
  }));

  const strokeProps = {
    fill: 'none',
    stroke: theme.text.primary,
    strokeWidth: STROKE_WIDTH,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const;

  return (
    <View style={styles.segment} testID="read-aloud-control-speaker">
      <View style={styles.icon}>
        <Svg
          width={ICON_SIZE}
          height={ICON_SIZE}
          viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
        >
          <Path d={CONE} {...strokeProps} />
        </Svg>
        <Reanimated.View
          style={[StyleSheet.absoluteFill, wavesStyle]}
          testID="read-aloud-control-speaker-waves"
        >
          <Svg
            width={ICON_SIZE}
            height={ICON_SIZE}
            viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
          >
            <Path d={NEAR_WAVE} {...strokeProps} />
            <Path d={FAR_WAVE} {...strokeProps} />
          </Svg>
        </Reanimated.View>
      </View>
    </View>
  );
}

const createStyles = () =>
  StyleSheet.create({
    segment: {
      flexShrink: 0,
      width: SEGMENT_WIDTH,
      height: PILL_HEIGHT,
      paddingLeft: space.three,
      justifyContent: 'center',
    },
    icon: {
      width: ICON_SIZE,
      height: ICON_SIZE,
    },
  });
