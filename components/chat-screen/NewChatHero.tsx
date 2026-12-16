import React, { RefObject } from 'react';
import {
  StyleSheet,
  type HostInstance,
  type TextLayoutEvent,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOffsetAlongFold } from '../../hooks/useOffsetAlongFold';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { space, textStyles } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import {
  NEW_CHAT_HEADING,
  NEW_CHAT_REST_BOTTOM_FRACTION,
} from '../../constants/chat-screen';
import WhatsNewBadge from '../WhatsNewBadge';
import { GUTTER } from './attachments/constants';
import { EMPTY_STATE_CONTENT_EXIT_MS } from './gradientHandoff';

const GAP_ABOVE_BAR = space.four;
const HERO_RETURN_MS = 220;
const HERO_FADE_DISTANCE = space.six;

export const heroPushUp = (barTop: number, restBottom: number): number => {
  'worklet';
  return Math.min(0, barTop - GAP_ABOVE_BAR - restBottom);
};

export const heroOpacityBelowHeader = (
  heroTop: number,
  headerBottom: number
): number => {
  'worklet';
  const overlap = headerBottom - heroTop;
  return Math.min(1, Math.max(0, 1 - overlap / HERO_FADE_DISTANCE));
};

interface Props {
  screenHeight: number;
  headerBottom?: number;
  headingOffset?: number;
  barHeight: SharedValue<number>;
  keyboardLift: SharedValue<number>;
  onWhatsNewOpenChange?: (open: boolean) => void;
  headingRef?: RefObject<HostInstance | null>;
  onHeadingLayout?: (event: TextLayoutEvent) => void;
  headingReveal?: SharedValue<number>;
  badgeReveal?: SharedValue<number>;
}

const NewChatHero = ({
  screenHeight,
  headerBottom = 0,
  headingOffset = 0,
  barHeight,
  keyboardLift,
  onWhatsNewOpenChange,
  headingRef,
  onHeadingLayout,
  headingReveal,
  badgeReveal,
}: Props) => {
  const restBottom = screenHeight * NEW_CHAT_REST_BOTTOM_FRACTION;
  const { left, right } = useSafeAreaInsets();
  const { styles } = useThemedStyles(
    createStyles,
    screenHeight - restBottom,
    left,
    right
  );

  const heroHeight = useSharedValue(0);
  const towardTitle = useOffsetAlongFold(headingOffset);

  const pushStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: heroPushUp(
          screenHeight - barHeight.get() + keyboardLift.get(),
          restBottom
        ),
      },
      { translateX: towardTitle.get() },
    ],
  }));

  const fitStyle = useAnimatedStyle(() => {
    const lift = heroPushUp(
      screenHeight - barHeight.get() + keyboardLift.get(),
      restBottom
    );
    return {
      opacity: heroOpacityBelowHeader(
        restBottom - heroHeight.get() + lift,
        headerBottom
      ),
    };
  });

  const revealStyle = useAnimatedStyle(() => ({
    opacity: headingReveal ? headingReveal.get() : 1,
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: badgeReveal ? badgeReveal.get() : 1,
  }));

  return (
    <Animated.View
      style={[styles.container, pushStyle]}
      entering={FadeIn.duration(HERO_RETURN_MS)}
      exiting={FadeOut.duration(EMPTY_STATE_CONTENT_EXIT_MS)}
      pointerEvents="box-none"
      testID="new-chat-hero"
      onLayout={(event) => heroHeight.set(event.nativeEvent.layout.height)}
    >
      <Animated.View
        style={[styles.content, fitStyle]}
        pointerEvents="box-none"
        testID="new-chat-hero-content"
      >
        <Animated.View style={badgeStyle}>
          <WhatsNewBadge onSheetOpenChange={onWhatsNewOpenChange} />
        </Animated.View>
        <Animated.Text
          ref={headingRef}
          style={[styles.heading, revealStyle]}
          accessibilityRole="header"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          onTextLayout={onHeadingLayout}
        >
          {NEW_CHAT_HEADING}
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
};

export default NewChatHero;

const createStyles = (
  theme: Theme,
  distanceFromBottom: number,
  leadingInset: number,
  trailingInset: number
) =>
  StyleSheet.create({
    container: {
      position: 'absolute',
      left: GUTTER + leadingInset,
      right: GUTTER + trailingInset,
      bottom: distanceFromBottom,
      zIndex: 1,
      elevation: 1,
    },
    content: {
      alignItems: 'center',
      gap: space.four,
    },
    heading: {
      ...textStyles.titleH1,
      color: theme.text.primary,
      textAlign: 'center',
    },
  });
