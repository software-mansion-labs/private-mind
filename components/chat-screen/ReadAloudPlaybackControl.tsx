import React, { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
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
import { scheduleOnRN } from 'react-native-worklets';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import {
  useReadAloudStore,
  type ReadAloudPhase,
} from '../../store/readAloudStore';
import {
  READ_ALOUD_PLAYBACK_POLL_MS,
  READ_ALOUD_PREVIEW_SLOT,
} from '../../constants/read-aloud';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { space } from '../../constants/design-system';
import { Theme, withAlpha } from '../../styles/colors';
import {
  elapsedSecondsOf,
  formatPlaybackClock,
} from '../../utils/readAloudProgress';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { pressedOpacity } from '../../styles/pressable';
import { Glass, LIQUID_GLASS } from '../Glass';
import CloseIcon from '../../assets/icons/close.svg';
import PauseIcon from '../../assets/icons/player_pause.svg';
import PlayIcon from '../../assets/icons/player_play.svg';
import ReplayIcon from '../../assets/icons/replay.svg';
import VolumeIcon from '../../assets/icons/volume.svg';
import {
  SCROLL_BUTTON_ENTER_MS,
  SCROLL_BUTTON_EXIT_MS,
} from './ScrollToLatestButton';

const PILL_HEIGHT = 56;
const TOGGLE_SEGMENT_WIDTH = 56;
const CLOSE_SEGMENT_WIDTH = 44;
const PLAY_ICON_SIZE = 28;
const CLOSE_ICON_SIZE = 16;
const SPEAKER_ICON_SIZE = 20;
const SPEAKER_SEGMENT_WIDTH = 36;
const SWEEP_BAND_WIDTH = 120;
const SWEEP_DURATION_MS = 1400;
const SWEEP_PEAK_ALPHA = 0.28;
const STILL_TINT_ALPHA = 0.1;
const FINISHED_FILL_OPACITY = 0.5;
const ANNOUNCER_SIZE = 1;
const HIDDEN_SCALE = 0.6;
const HIDDEN_DRIFT_PX = 10;
const ENTER_OVERSHOOT = 1.8;
const OPACITY_RAMP = 1.6;

type MainAction = 'spinner' | 'pause' | 'play' | 'replay';
type FillSource = 'none' | 'playback' | 'full';
type FillTone = 'accent' | 'neutral' | 'finished';
type StatusKind = 'word' | 'clock';

interface Clock {
  elapsed: string;
  position: string;
}

const PREPARING_TEXT = 'Preparing…';

const STATUS_TEXT: Record<ReadAloudPhase, (clock: Clock) => string> = {
  idle: () => '',
  downloading: () => PREPARING_TEXT,
  preparing: () => PREPARING_TEXT,
  synthesizing: () => PREPARING_TEXT,
  speaking: ({ elapsed }) => elapsed,
  buffering: ({ elapsed }) => elapsed,
  paused: ({ elapsed }) => elapsed,
  finished: () => 'Play again',
};

const STATUS_KIND: Record<ReadAloudPhase, StatusKind> = {
  idle: 'word',
  downloading: 'word',
  preparing: 'word',
  synthesizing: 'word',
  speaking: 'clock',
  buffering: 'clock',
  paused: 'clock',
  finished: 'word',
};

const SPOKEN_STATUS: Record<ReadAloudPhase, (clock: Clock) => string> = {
  idle: () => '',
  downloading: () => 'Preparing',
  preparing: () => 'Preparing',
  synthesizing: () => 'Preparing',
  speaking: ({ position }) => `Playing, ${position}`,
  buffering: ({ position }) => `Preparing more, ${position}`,
  paused: ({ position }) => `Paused, ${position}`,
  finished: () => 'Finished',
};

const PHASE_ANNOUNCEMENTS: Record<ReadAloudPhase, string> = {
  idle: '',
  downloading: 'Downloading voice',
  preparing: 'Getting ready',
  synthesizing: 'Preparing audio',
  speaking: 'Playing',
  buffering: 'Preparing more',
  paused: 'Paused',
  finished: 'Finished',
};

const MAIN_ACTION: Record<ReadAloudPhase, MainAction> = {
  idle: 'pause',
  downloading: 'spinner',
  preparing: 'spinner',
  synthesizing: 'spinner',
  speaking: 'pause',
  buffering: 'spinner',
  paused: 'play',
  finished: 'replay',
};

const ACTION_ICONS = {
  pause: PauseIcon,
  play: PlayIcon,
  replay: ReplayIcon,
};

const MAIN_LABELS: Record<ReadAloudPhase, string> = {
  idle: 'Pause',
  downloading: 'Downloading voice',
  preparing: 'Getting ready',
  synthesizing: 'Preparing audio',
  speaking: 'Pause',
  buffering: 'Preparing more speech',
  paused: 'Resume',
  finished: 'Play again',
};

const CLOSE_LABELS: Record<ReadAloudPhase, string> = {
  idle: 'Stop',
  downloading: 'Stop',
  preparing: 'Stop',
  synthesizing: 'Stop',
  speaking: 'Stop',
  buffering: 'Stop',
  paused: 'Stop',
  finished: 'Close',
};

const FILL_SOURCES: Record<ReadAloudPhase, FillSource> = {
  idle: 'none',
  downloading: 'none',
  preparing: 'none',
  synthesizing: 'none',
  speaking: 'playback',
  buffering: 'playback',
  paused: 'playback',
  finished: 'full',
};

const FILL_TONES: Record<ReadAloudPhase, FillTone> = {
  idle: 'accent',
  downloading: 'accent',
  preparing: 'accent',
  synthesizing: 'accent',
  speaking: 'accent',
  buffering: 'accent',
  paused: 'neutral',
  finished: 'finished',
};

const SHOWS_SWEEP: Record<ReadAloudPhase, boolean> = {
  idle: false,
  downloading: false,
  preparing: false,
  synthesizing: false,
  speaking: false,
  buffering: true,
  paused: false,
  finished: false,
};

const toPercentWidth = (fraction: number) =>
  `${Math.min(1, Math.max(0, fraction)) * 100}%` as const;

const positionOf = (elapsed: string, totalSeconds: number | null) =>
  totalSeconds ? `${elapsed} of ${formatPlaybackClock(totalSeconds)}` : elapsed;

interface Props {
  messageIds: number[];
  offset: number;
}

export default function ReadAloudPlaybackControl({
  messageIds,
  offset,
}: Props) {
  const { styles, theme } = useThemedStyles(createStyles);
  const messageId = useReadAloudStore((state) => state.messageId);
  const phase = useReadAloudStore((state) => state.phase);
  const totalSeconds = useReadAloudStore((state) => state.totalSeconds);
  const getPlaybackFraction = useReadAloudStore(
    (state) => state.getPlaybackFraction
  );
  const pause = useReadAloudStore((state) => state.pause);
  const resume = useReadAloudStore((state) => state.resume);
  const replay = useReadAloudStore((state) => state.replay);
  const dismiss = useReadAloudStore((state) => state.dismiss);
  const { width: windowWidth } = useWindowDimensions();

  const visible =
    phase !== 'idle' &&
    messageId !== null &&
    messageId !== READ_ALOUD_PREVIEW_SLOT &&
    messageIds.includes(messageId);

  const [lastVisiblePhase, setLastVisiblePhase] =
    useState<ReadAloudPhase>('speaking');
  const [mounted, setMounted] = useState(visible);
  const shownPhase = visible ? phase : lastVisiblePhase;

  useEffect(() => {
    if (visible) setLastVisiblePhase(phase);
  }, [visible, phase]);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !visible) return;
    AccessibilityInfo.announceForAccessibility(PHASE_ANNOUNCEMENTS[phase]);
  }, [visible, phase]);

  const shown = useSharedValue(visible ? 1 : 0);
  const [glassSettled, setGlassSettled] = useState(visible);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      shown.set(
        withTiming(
          1,
          {
            duration: SCROLL_BUTTON_ENTER_MS,
            easing: Easing.out(Easing.back(ENTER_OVERSHOOT)),
          },
          (finished) => {
            if (finished) scheduleOnRN(setGlassSettled, true);
          }
        )
      );
      return;
    }
    setGlassSettled(false);
    shown.set(
      withTiming(
        0,
        { duration: SCROLL_BUTTON_EXIT_MS, easing: Easing.in(Easing.quad) },
        (finished) => {
          if (finished) scheduleOnRN(setMounted, false);
        }
      )
    );
  }, [shown, visible]);

  const animatedStyle = useAnimatedStyle(() => {
    const entrance = shown.get();
    return {
      opacity: Math.min(1, entrance * OPACITY_RAMP),
      transform: [
        {
          translateY: -interpolate(entrance, [0, 1], [HIDDEN_DRIFT_PX, 0]),
        },
        { scale: interpolate(entrance, [0, 1], [HIDDEN_SCALE, 1]) },
      ],
    };
  });

  const [playbackFraction, setPlaybackFraction] = useState(0);
  const fillSource = FILL_SOURCES[shownPhase];
  const followsPlayback = fillSource === 'playback';
  useEffect(() => {
    if (!followsPlayback) setPlaybackFraction(0);
    if (!visible || !followsPlayback) return;
    const poll = () => setPlaybackFraction(getPlaybackFraction());
    poll();
    const timer = setInterval(poll, READ_ALOUD_PLAYBACK_POLL_MS);
    return () => clearInterval(timer);
  }, [visible, followsPlayback, getPlaybackFraction]);

  const reducedMotion = useReducedMotion();
  const sweeping = visible && SHOWS_SWEEP[shownPhase];
  const animatesSweep = sweeping && !reducedMotion;
  const trackWidth = useSharedValue(0);
  const sweep = useSharedValue(0);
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

  const fillFractions: Record<FillSource, number> = {
    none: 0,
    playback: playbackFraction,
    full: 1,
  };
  const fillFraction = fillFractions[fillSource];
  const fillToneStyles = {
    accent: styles.fillAccent,
    neutral: styles.fillNeutral,
    finished: styles.fillFinished,
  };
  const sweepColors: [string, string, string] = [
    withAlpha(theme.text.accent, 0),
    withAlpha(theme.text.accent, SWEEP_PEAK_ALPHA),
    withAlpha(theme.text.accent, 0),
  ];

  const elapsed = formatPlaybackClock(
    elapsedSecondsOf(playbackFraction, totalSeconds)
  );
  const clock = { elapsed, position: positionOf(elapsed, totalSeconds) };
  const status = STATUS_TEXT[shownPhase](clock);
  const statusStyles: Record<StatusKind, typeof styles.status> = {
    word: styles.status,
    clock: styles.clock,
  };

  const mainHandlers = { pause, play: resume, replay };
  const action = MAIN_ACTION[shownPhase];
  const isSpinner = action === 'spinner';
  const ActionIcon = isSpinner ? null : ACTION_ICONS[action];
  const handleMainPress = isSpinner ? undefined : mainHandlers[action];

  if (!visible && !mounted) return null;

  return (
    <Reanimated.View
      style={[
        styles.shell,
        { maxWidth: windowWidth - 2 * space.four },
        { top: offset },
        animatedStyle,
      ]}
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
      testID="read-aloud-control-shell"
    >
      <Glass
        radius={PILL_HEIGHT / 2}
        active={!LIQUID_GLASS || glassSettled}
        style={styles.pill}
        testID="read-aloud-control-pill"
      >
        <View
          pointerEvents="none"
          style={styles.frame}
          testID="read-aloud-control-frame"
        />
        <View
          pointerEvents="none"
          style={styles.track}
          onLayout={handleTrackLayout}
          testID="read-aloud-control-track"
        >
          {fillFraction > 0 && (
            <View
              style={[
                styles.fill,
                fillToneStyles[FILL_TONES[shownPhase]],
                { width: toPercentWidth(fillFraction) },
              ]}
              testID="read-aloud-control-fill"
            />
          )}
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
            <View
              style={styles.stillTint}
              testID="read-aloud-control-still-tint"
            />
          )}
        </View>
        <Pressable
          style={({ pressed }) => [
            styles.main,
            pressed && !isSpinner && pressedOpacity,
          ]}
          onPress={handleMainPress}
          disabled={isSpinner}
          accessibilityRole="button"
          accessibilityLabel={MAIN_LABELS[shownPhase]}
          accessibilityValue={{ text: SPOKEN_STATUS[shownPhase](clock) }}
          testID="read-aloud-control-toggle"
        >
          <View style={styles.speaker}>
            <VolumeIcon
              width={SPEAKER_ICON_SIZE}
              height={SPEAKER_ICON_SIZE}
              style={styles.icon}
            />
          </View>
          <Text
            style={statusStyles[STATUS_KIND[shownPhase]]}
            numberOfLines={1}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            testID="read-aloud-control-status"
          >
            {status}
          </Text>
          <Text
            style={styles.announcer}
            accessibilityLiveRegion="polite"
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            testID="read-aloud-control-announcer"
          >
            {PHASE_ANNOUNCEMENTS[shownPhase]}
          </Text>
          <View style={styles.segment}>
            {ActionIcon ? (
              <ActionIcon
                width={PLAY_ICON_SIZE}
                height={PLAY_ICON_SIZE}
                style={styles.icon}
              />
            ) : (
              <ActivityIndicator size="large" color={theme.text.primary} />
            )}
          </View>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.segment,
            styles.closeSegment,
            pressed && pressedOpacity,
          ]}
          onPress={dismiss}
          accessibilityRole="button"
          accessibilityLabel={CLOSE_LABELS[shownPhase]}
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
      flexShrink: 1,
      minWidth: 0,
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
    },
    frame: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      borderRadius: PILL_HEIGHT / 2,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border.popover,
    },
    speaker: {
      flexShrink: 0,
      width: SPEAKER_SEGMENT_WIDTH,
      height: PILL_HEIGHT,
      paddingLeft: space.three,
      justifyContent: 'center',
    },
    status: {
      flexShrink: 1,
      minWidth: 0,
      paddingHorizontal: space.two,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    clock: {
      flexShrink: 1,
      minWidth: 0,
      paddingHorizontal: space.two,
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.lg,
      fontVariant: ['tabular-nums'],
      color: theme.text.primary,
    },
    announcer: {
      position: 'absolute',
      width: ANNOUNCER_SIZE,
      height: ANNOUNCER_SIZE,
      opacity: 0,
    },
    main: {
      height: PILL_HEIGHT,
      flexShrink: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
    },
    segment: {
      flexShrink: 0,
      minWidth: TOGGLE_SEGMENT_WIDTH,
      height: PILL_HEIGHT,
      justifyContent: 'center',
      alignItems: 'center',
    },
    closeSegment: {
      minWidth: CLOSE_SEGMENT_WIDTH,
    },
    icon: {
      color: theme.text.primary,
    },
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
