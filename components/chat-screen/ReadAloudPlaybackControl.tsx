import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import Reanimated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import {
  useReadAloudStore,
  type ReadAloudPhase,
} from '../../store/readAloudStore';
import { READ_ALOUD_PREVIEW_SLOT } from '../../constants/read-aloud';
import { space } from '../../constants/design-system';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { pressedOpacity } from '../../styles/pressable';
import { Glass } from '../Glass';
import CloseIcon from '../../assets/icons/close.svg';
import PauseIcon from '../../assets/icons/player_pause.svg';
import PlayIcon from '../../assets/icons/player_play.svg';
import {
  SCROLL_BUTTON_ENTER_MS,
  SCROLL_BUTTON_EXIT_MS,
} from './ScrollToLatestButton';

export type ReadAloudControlPlacement = 'top' | 'bottom';

const PILL_HEIGHT = 56;
const TOGGLE_SEGMENT_WIDTH = 56;
const CLOSE_SEGMENT_WIDTH = 44;
const PLAY_ICON_SIZE = 28;
const CLOSE_ICON_SIZE = 16;
const HIDDEN_SCALE = 0.6;
const HIDDEN_DRIFT_PX = 10;
const PERCENT = 100;
const ENTER_OVERSHOOT = 1.8;
const OPACITY_RAMP = 1.6;

const ENTRY_DRIFT_SIGN: Record<ReadAloudControlPlacement, number> = {
  top: -1,
  bottom: 1,
};

const TOGGLE_LABELS: Record<ReadAloudPhase, string> = {
  idle: 'Pause reading',
  downloading: 'Preparing to read aloud',
  preparing: 'Preparing to read aloud',
  speaking: 'Pause reading',
  buffering: 'Preparing more speech',
  paused: 'Resume reading',
};

interface Props {
  messageIds: number[];
  placement: ReadAloudControlPlacement;
  offset: number;
  lift?: SharedValue<number>;
}

export default function ReadAloudPlaybackControl({
  messageIds,
  placement,
  offset,
  lift,
}: Props) {
  const { styles, theme } = useThemedStyles(createStyles);
  const messageId = useReadAloudStore((state) => state.messageId);
  const phase = useReadAloudStore((state) => state.phase);
  const downloadProgress = useReadAloudStore((state) => state.downloadProgress);
  const chunkIndex = useReadAloudStore((state) => state.chunkIndex);
  const totalChunks = useReadAloudStore((state) => state.totalChunks);
  const hasBuffered = useReadAloudStore((state) => state.hasBuffered);
  const pause = useReadAloudStore((state) => state.pause);
  const resume = useReadAloudStore((state) => state.resume);
  const stop = useReadAloudStore((state) => state.stop);

  const visible =
    phase !== 'idle' &&
    messageId !== null &&
    messageId !== READ_ALOUD_PREVIEW_SLOT &&
    messageIds.includes(messageId);

  const lastVisiblePhase = useRef<ReadAloudPhase>('speaking');
  if (visible) lastVisiblePhase.current = phase;
  const shownPhase = visible ? phase : lastVisiblePhase.current;

  const shown = useSharedValue(visible ? 1 : 0);
  useEffect(() => {
    shown.set(
      visible
        ? withTiming(1, {
            duration: SCROLL_BUTTON_ENTER_MS,
            easing: Easing.out(Easing.back(ENTER_OVERSHOOT)),
          })
        : withTiming(0, {
            duration: SCROLL_BUTTON_EXIT_MS,
            easing: Easing.in(Easing.quad),
          })
    );
  }, [shown, visible]);

  const animatedStyle = useAnimatedStyle(() => {
    const entrance = shown.get();
    return {
      opacity: Math.min(1, entrance * OPACITY_RAMP),
      transform: [
        { translateY: lift ? lift.get() : 0 },
        {
          translateY:
            ENTRY_DRIFT_SIGN[placement] *
            interpolate(entrance, [0, 1], [HIDDEN_DRIFT_PX, 0]),
        },
        { scale: interpolate(entrance, [0, 1], [HIDDEN_SCALE, 1]) },
      ],
    };
  });

  const placementStyle =
    placement === 'top' ? { top: offset } : { bottom: offset };

  const isTransient =
    shownPhase === 'downloading' ||
    shownPhase === 'preparing' ||
    shownPhase === 'buffering';
  const showsProgress = hasBuffered && totalChunks > 1 && !isTransient;
  const showsBufferingProgress =
    hasBuffered && totalChunks > 1 && shownPhase === 'buffering';
  const progressText = `${chunkIndex + 1}/${totalChunks}`;

  const renderToggle = () => {
    if (isTransient) {
      return (
        <>
          <ActivityIndicator size="large" color={theme.text.primary} />
          {shownPhase === 'downloading' && (
            <Text style={styles.caption}>
              {Math.round(downloadProgress * PERCENT)}%
            </Text>
          )}
          {showsBufferingProgress && (
            <Text style={styles.caption}>{progressText}</Text>
          )}
        </>
      );
    }
    const Icon = shownPhase === 'paused' ? PlayIcon : PauseIcon;
    return (
      <>
        <Icon
          width={PLAY_ICON_SIZE}
          height={PLAY_ICON_SIZE}
          style={styles.icon}
        />
        {showsProgress && <Text style={styles.caption}>{progressText}</Text>}
      </>
    );
  };

  const handleToggle = shownPhase === 'paused' ? resume : pause;
  const widensSegment = isTransient || showsProgress;

  return (
    <Reanimated.View
      style={[styles.shell, placementStyle, animatedStyle]}
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
      testID="read-aloud-control-shell"
    >
      <Glass radius={PILL_HEIGHT / 2} style={styles.pill}>
        <Pressable
          style={({ pressed }) => [
            styles.segment,
            widensSegment && styles.widenedSegment,
            pressed && !isTransient && pressedOpacity,
          ]}
          onPress={handleToggle}
          disabled={isTransient}
          accessibilityRole="button"
          accessibilityLabel={TOGGLE_LABELS[shownPhase]}
          testID="read-aloud-control-toggle"
        >
          {renderToggle()}
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.segment,
            styles.closeSegment,
            pressed && pressedOpacity,
          ]}
          onPress={stop}
          accessibilityRole="button"
          accessibilityLabel="Stop reading"
          testID="read-aloud-control-stop"
        >
          <CloseIcon
            width={CLOSE_ICON_SIZE}
            height={CLOSE_ICON_SIZE}
            style={styles.icon}
          />
        </Pressable>
      </Glass>
    </Reanimated.View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    shell: {
      position: 'absolute',
      right: space.four,
      height: PILL_HEIGHT,
      zIndex: 5,
      elevation: 5,
    },
    pill: {
      height: PILL_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
    },
    segment: {
      minWidth: TOGGLE_SEGMENT_WIDTH,
      height: PILL_HEIGHT,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: space.one,
    },
    widenedSegment: {
      paddingHorizontal: space.two,
    },
    closeSegment: {
      minWidth: CLOSE_SEGMENT_WIDTH,
    },
    icon: {
      color: theme.text.primary,
    },
    caption: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
  });
