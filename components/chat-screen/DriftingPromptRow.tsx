import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withDecay,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import type { PromptSuggestion } from '../../constants/default-prompts';
import { pressedOpacity } from '../../styles/pressable';
import { GUTTER } from './attachments/constants';
import { Glass, LIQUID_GLASS } from '../Glass';
import {
  DRIFT_RESUME_MS,
  DRIFT_SETTLE_MS,
  ROW_DRAG_SLOP,
  driftStep,
  rowCopyCount,
  rowPositionFor,
  wrapRowOffset,
  type DriftDirection,
} from './promptRowMotion';
import { useWindowSideInsets } from '../safe-area/SideSafeArea';
import { useVerticalBarSide } from '../../hooks/useVerticalBarSide';
import { useScreenWidth, useSidebar } from '../drawer/SidebarContext';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';

const PILL_HEIGHT = 44;
const RAIL_EDGE_FADE = 56;
const COPY_ON_SCREEN_AT_REST = 1;
const ICON_TILE_SIZE = 24;
const ICON_SIZE = 14;
const PILL_SHADOW_ROOM = space.two;

interface Props {
  suggestions: PromptSuggestion[];
  direction: DriftDirection;
  running: boolean;
  onSelectPrompt: (prompt: string) => void;
}

const DriftingPromptRow = ({
  suggestions,
  direction,
  running,
  onSelectPrompt,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const windowSides = useWindowSideInsets();
  const railSide = useVerticalBarSide();
  const { width: windowWidth } = useScreenWidth();
  const {
    available: besideSidebarRail,
    visible: sidebarShown,
    railMirrorWidth,
  } = useSidebar();
  const besideRailMirror = !sidebarShown && railMirrorWidth > 0;
  const railWidth = railSide ? windowSides[railSide] : 0;
  const viewportWidth = windowWidth - railWidth;
  const viewportEdges = useMemo(
    () => ({
      marginLeft: -GUTTER - (railSide === 'left' ? 0 : windowSides.left),
      marginRight: -GUTTER - (railSide === 'right' ? 0 : windowSides.right),
    }),
    [railSide, windowSides.left, windowSides.right]
  );
  const railFadeMask = useMemo(() => {
    const fadesAtLeft = railSide === 'left' || besideSidebarRail;
    const fadesAtRight = railSide === 'right' || besideRailMirror;
    if (!fadesAtLeft && !fadesAtRight) return null;
    return (
      <View style={[StyleSheet.absoluteFill, styles.maskRow]}>
        {fadesAtLeft && (
          <LinearGradient
            colors={['transparent', '#000']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.maskFade}
          />
        )}
        <View style={styles.maskSolid} />
        {fadesAtRight && (
          <LinearGradient
            colors={['#000', 'transparent']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.maskFade}
          />
        )}
      </View>
    );
  }, [besideRailMirror, besideSidebarRail, railSide, styles]);
  const reducedMotion = useReducedMotion();
  const [measuredCycle, setMeasuredCycle] = useState(0);

  const { offset, cycleWidth } = rowPositionFor(direction, GUTTER);
  const driftShare = useSharedValue(0);
  const gliding = useSharedValue(false);

  const { setActive } = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (gliding.get() || !timeSincePreviousFrame) return;
    offset.set(
      offset.get() +
        driftStep(direction, driftShare.get(), timeSincePreviousFrame)
    );
  }, false);

  useEffect(() => {
    const drifting = running && !reducedMotion;
    setActive(drifting);
    cancelAnimation(driftShare);
    driftShare.set(
      drifting
        ? withDelay(
            DRIFT_SETTLE_MS,
            withTiming(1, { duration: DRIFT_RESUME_MS })
          )
        : 0
    );
  }, [driftShare, reducedMotion, running, setActive]);

  const handleCycleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width } = event.nativeEvent.layout;
      cycleWidth.set(width);
      setMeasuredCycle(width);
    },
    [cycleWidth]
  );

  const dragGesture = useMemo(() => {
    const resumeDrift = () => {
      'worklet';
      gliding.set(false);
      driftShare.set(withTiming(1, { duration: DRIFT_RESUME_MS }));
    };

    return Gesture.Pan()
      .activeOffsetX([-ROW_DRAG_SLOP, ROW_DRAG_SLOP])
      .failOffsetY([-ROW_DRAG_SLOP, ROW_DRAG_SLOP])
      .onBegin(() => {
        cancelAnimation(offset);
        cancelAnimation(driftShare);
        gliding.set(false);
        driftShare.set(0);
      })
      .onChange((event) => {
        offset.set(offset.get() + event.changeX);
      })
      .onEnd((event, success) => {
        if (!success) return;
        gliding.set(true);
        offset.set(
          withDecay({ velocity: event.velocityX }, (finished) => {
            if (finished) resumeDrift();
          })
        );
      })
      .onFinalize((_event, success) => {
        if (!success) resumeDrift();
      });
  }, [driftShare, gliding, offset]);

  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: wrapRowOffset(offset.get(), cycleWidth.get()) }],
  }));

  const copies = Array.from(
    { length: rowCopyCount(viewportWidth, measuredCycle) },
    (_, copy) => copy
  );

  return (
    <GestureDetector gesture={dragGesture}>
      <View style={[styles.viewport, viewportEdges]} collapsable={false}>
        <FadeTowardRail mask={railFadeMask}>
          <Animated.View style={[styles.track, trackStyle]}>
            {copies.map((copy) => (
              <View
                key={copy}
                style={styles.copy}
                onLayout={copy === 0 ? handleCycleLayout : undefined}
                accessibilityElementsHidden={copy !== COPY_ON_SCREEN_AT_REST}
                importantForAccessibility={
                  copy === COPY_ON_SCREEN_AT_REST
                    ? 'auto'
                    : 'no-hide-descendants'
                }
              >
                {suggestions.map((suggestion) => (
                  <SuggestionPill
                    key={suggestion.id}
                    suggestion={suggestion}
                    onSelectPrompt={onSelectPrompt}
                  />
                ))}
              </View>
            ))}
          </Animated.View>
        </FadeTowardRail>
      </View>
    </GestureDetector>
  );
};

const FadeTowardRail = ({
  mask,
  children,
}: {
  mask: React.ReactElement | null;
  children: React.ReactNode;
}) =>
  mask ? (
    <MaskedView maskElement={mask}>{children}</MaskedView>
  ) : (
    <>{children}</>
  );

interface PillProps {
  suggestion: PromptSuggestion;
  onSelectPrompt: (prompt: string) => void;
}

const SuggestionPill = memo(function Pill({
  suggestion,
  onSelectPrompt,
}: PillProps) {
  const { styles, theme } = useThemedStyles(createStyles);
  const { icon: Icon, tone } = suggestion;
  const toneColors = theme.label[tone];

  return (
    <Glass
      radius={PILL_HEIGHT / 2}
      fallbackTint={theme.bg.chatBar}
      materialOnMount
    >
      <Pressable
        style={({ pressed }) => [styles.pill, pressed && pressedOpacity]}
        onPress={() => onSelectPrompt(suggestion.prompt)}
        accessibilityRole="button"
        accessibilityLabel={`${suggestion.title}: ${suggestion.prompt}`}
        testID="prompt-suggestion-pill"
      >
        <View
          style={[styles.iconTile, { backgroundColor: toneColors.background }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID="prompt-suggestion-tile"
        >
          <Icon
            width={ICON_SIZE}
            height={ICON_SIZE}
            style={{ color: toneColors.foreground }}
          />
        </View>
        <Text
          style={styles.title}
          numberOfLines={1}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {suggestion.title}
        </Text>
      </Pressable>
    </Glass>
  );
});

export default DriftingPromptRow;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    viewport: {
      overflow: LIQUID_GLASS ? 'visible' : 'hidden',
      paddingVertical: PILL_SHADOW_ROOM,
      marginVertical: -PILL_SHADOW_ROOM,
    },
    maskRow: {
      flexDirection: 'row',
    },
    maskSolid: {
      flex: 1,
      backgroundColor: '#000',
    },
    maskFade: {
      width: RAIL_EDGE_FADE,
    },
    track: {
      flexDirection: 'row',
      alignSelf: 'flex-start',
    },
    copy: {
      flexDirection: 'row',
      gap: space.two,
      paddingRight: space.two,
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: PILL_HEIGHT,
      gap: space.two,
      paddingLeft: space.twoHalf,
      paddingRight: space.four,
    },
    iconTile: {
      width: ICON_TILE_SIZE,
      height: ICON_TILE_SIZE,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontSize: fontSizes.sm,
      lineHeight: lineHeights.sm,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
  });
