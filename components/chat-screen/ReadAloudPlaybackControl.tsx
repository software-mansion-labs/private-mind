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
} from 'react-native';
import Reanimated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import {
  useReadAloudStore,
  type ReadAloudPhase,
} from '../../store/readAloudStore';
import {
  READ_ALOUD_MAX_PERCENT,
  READ_ALOUD_PLAYBACK_POLL_MS,
  READ_ALOUD_PREVIEW_SLOT,
} from '../../constants/read-aloud';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { space } from '../../constants/design-system';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { pressedOpacity } from '../../styles/pressable';
import { Glass } from '../Glass';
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
const PROGRESS_HEIGHT = 2;
const PROGRESS_BOTTOM = 5;
const PROGRESS_INSET = 20;
const TRACK_OPACITY = 0.15;
const HIDDEN_SCALE = 0.6;
const HIDDEN_DRIFT_PX = 10;
const ENTER_OVERSHOOT = 1.8;
const OPACITY_RAMP = 1.6;

type MainAction = 'spinner' | 'pause' | 'play' | 'replay';
type ProgressSource = 'download' | 'synthesis' | 'playback' | 'none';

const STATUS_TEXT: Record<ReadAloudPhase, (percent: number) => string> = {
  idle: () => 'Playing',
  downloading: (percent) => `Downloading voice ${percent}%`,
  preparing: () => 'Getting ready…',
  synthesizing: (percent) => `Preparing audio ${percent}%`,
  speaking: () => 'Playing',
  buffering: () => 'Preparing more…',
  paused: () => 'Paused',
  finished: () => 'Listen again',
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
  finished: 'Listen again',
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

const PROGRESS_SOURCES: Record<ReadAloudPhase, ProgressSource> = {
  idle: 'none',
  downloading: 'download',
  preparing: 'none',
  synthesizing: 'synthesis',
  speaking: 'playback',
  buffering: 'playback',
  paused: 'playback',
  finished: 'none',
};

const toPercent = (fraction: number) =>
  Math.min(
    READ_ALOUD_MAX_PERCENT,
    Math.floor(fraction * READ_ALOUD_MAX_PERCENT)
  );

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
  const downloadProgress = useReadAloudStore((state) => state.downloadProgress);
  const synthesisProgress = useReadAloudStore(
    (state) => state.synthesisProgress
  );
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
  useEffect(() => {
    if (visible) {
      setMounted(true);
      shown.set(
        withTiming(1, {
          duration: SCROLL_BUTTON_ENTER_MS,
          easing: Easing.out(Easing.back(ENTER_OVERSHOOT)),
        })
      );
      return;
    }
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
  const followsPlayback = PROGRESS_SOURCES[shownPhase] === 'playback';
  useEffect(() => {
    if (!visible || !followsPlayback) return;
    const poll = () => setPlaybackFraction(getPlaybackFraction());
    poll();
    const timer = setInterval(poll, READ_ALOUD_PLAYBACK_POLL_MS);
    return () => clearInterval(timer);
  }, [visible, followsPlayback, getPlaybackFraction]);

  const progressFractions: Record<ProgressSource, number> = {
    download: downloadProgress,
    synthesis: synthesisProgress,
    playback: playbackFraction,
    none: 0,
  };
  const progressPercent = toPercent(
    progressFractions[PROGRESS_SOURCES[shownPhase]]
  );
  const statusPercent = toPercent(
    shownPhase === 'downloading' ? downloadProgress : synthesisProgress
  );
  const status = STATUS_TEXT[shownPhase](statusPercent);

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
        style={styles.pill}
        testID="read-aloud-control-pill"
      >
        <Pressable
          style={({ pressed }) => [
            styles.main,
            pressed && !isSpinner && pressedOpacity,
          ]}
          onPress={handleMainPress}
          disabled={isSpinner}
          accessibilityRole="button"
          accessibilityLabel={MAIN_LABELS[shownPhase]}
          accessibilityValue={{ text: status }}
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
            style={styles.status}
            numberOfLines={1}
            accessibilityLiveRegion="polite"
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            testID="read-aloud-control-status"
          >
            {status}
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
        {progressPercent > 0 && (
          <View pointerEvents="none" style={styles.progress}>
            <View style={styles.track} />
            <View
              style={[styles.fill, { width: `${progressPercent}%` }]}
              testID="read-aloud-control-progress"
            />
          </View>
        )}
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
    progress: {
      position: 'absolute',
      left: PROGRESS_INSET,
      right: PROGRESS_INSET,
      bottom: PROGRESS_BOTTOM,
      height: PROGRESS_HEIGHT,
    },
    track: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      borderRadius: PROGRESS_HEIGHT / 2,
      backgroundColor: theme.text.primary,
      opacity: TRACK_OPACITY,
    },
    fill: {
      height: PROGRESS_HEIGHT,
      borderRadius: PROGRESS_HEIGHT / 2,
      backgroundColor: theme.text.primary,
    },
  });
