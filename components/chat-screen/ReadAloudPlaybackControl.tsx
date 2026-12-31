import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useContentDimensions } from '../../hooks/useContentDimensions';
import Reanimated, {
  useAnimatedRef,
  useReducedMotion,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useReadAloudStore } from '../../store/readAloudStore';
import { READ_ALOUD_LIVE_SLOT } from '../../constants/read-aloud';
import {
  PILL_CLOSE_LABELS,
  PILL_MAIN_LABELS,
  PILL_PHASE_ANNOUNCEMENTS,
  PILL_SPOKEN_STATUS,
  PILL_STATUS,
  PILL_STATUS_DETAIL,
  playbackPositionCopy,
} from '../../constants/copy/read-aloud';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { space } from '../../constants/design-system';
import { Theme } from '../../styles/colors';
import {
  elapsedSecondsOf,
  formatPlaybackClock,
} from '../../utils/read-aloud/readAloudProgress';
import { pressedOpacity } from '../../styles/pressable';
import {
  formatDownloadPercent,
  hasDownloadStarted,
} from '../../utils/downloadProgress';
import { Glass } from '../Glass';
import CloseIcon from '../../assets/icons/close.svg';
import PillActionIcon from './read-aloud-pill/PillActionIcon';
import PillGlowRing from './read-aloud-pill/PillGlowRing';
import PillSpeaker, { type SpeakerWaves } from './read-aloud-pill/PillSpeaker';
import PillProgressTrack from './read-aloud-pill/PillProgressTrack';
import PillStatus from './read-aloud-pill/PillStatus';
import {
  FILL_SOURCES,
  FILL_TONES,
  MAIN_ACTION,
  PILL_HEIGHT,
  RING_MODES,
  SHOWS_SWEEP,
  STATUS_KIND,
  fillFractionOf,
  type RingMode,
} from './read-aloud-pill/pillPhases';
import { usePillPresence } from './read-aloud-pill/usePillPresence';
import { usePlaybackFraction } from './read-aloud-pill/usePlaybackFraction';

const TOGGLE_SEGMENT_WIDTH = 56;
const CLOSE_SEGMENT_WIDTH = 44;
const CLOSE_ICON_SIZE = 16;
const ANNOUNCER_SIZE = 1;

const positionOf = (elapsed: string, totalSeconds: number | null) =>
  totalSeconds
    ? playbackPositionCopy(elapsed, formatPlaybackClock(totalSeconds))
    : elapsed;

const speakerWavesOf = (mode: RingMode, canEmit: boolean): SpeakerWaves => {
  if (mode === 'playing' && canEmit) return 'emitted';
  if (mode === 'paused') return 'resting';
  return 'still';
};

interface Props {
  messageIds: number[];
  offset: number;
}

export default function ReadAloudPlaybackControl({
  messageIds,
  offset,
}: Props) {
  const { styles } = useThemedStyles(createStyles);
  const messageId = useReadAloudStore((state) => state.messageId);
  const phase = useReadAloudStore((state) => state.phase);
  const totalSeconds = useReadAloudStore((state) => state.totalSeconds);
  const downloadProgress = useReadAloudStore((state) => state.downloadProgress);
  const getElapsedSeconds = useReadAloudStore(
    (state) => state.getElapsedSeconds
  );
  const getPlaybackFraction = useReadAloudStore(
    (state) => state.getPlaybackFraction
  );
  const pause = useReadAloudStore((state) => state.pause);
  const resume = useReadAloudStore((state) => state.resume);
  const replay = useReadAloudStore((state) => state.replay);
  const dismiss = useReadAloudStore((state) => state.dismiss);
  const { width: contentWidth } = useContentDimensions();
  const { right: trailingInset } = useSafeAreaInsets();
  const shellRef = useAnimatedRef<Reanimated.View>();
  const maxPillWidth = contentWidth - 2 * space.four;

  const visible =
    phase !== 'idle' &&
    (messageId === READ_ALOUD_LIVE_SLOT ||
      (messageId !== null && messageIds.includes(messageId)));

  const { mounted, shownPhase, presenceStyle } = usePillPresence(
    visible,
    phase
  );
  const fillSource = FILL_SOURCES[shownPhase];
  const playbackFraction = usePlaybackFraction(
    fillSource === 'playback',
    visible,
    getPlaybackFraction
  );

  const lengthStillGrowing = totalSeconds === null;
  const secondsSoFar = usePlaybackFraction(
    fillSource === 'playback' && lengthStillGrowing,
    visible,
    getElapsedSeconds
  );
  const elapsed = formatPlaybackClock(
    lengthStillGrowing
      ? secondsSoFar
      : elapsedSecondsOf(playbackFraction, totalSeconds)
  );
  const clock = {
    elapsed,
    position: positionOf(elapsed, totalSeconds),
    downloaded: hasDownloadStarted(downloadProgress)
      ? formatDownloadPercent(downloadProgress)
      : null,
  };

  const mainHandlers = { pause, play: resume, replay };
  const action = MAIN_ACTION[shownPhase];
  const isSpinner = action === 'spinner';
  const reducedMotion = useReducedMotion();
  const [ringReady, setRingReady] = useState(false);
  const handleRingReady = useCallback(() => setRingReady(true), []);
  const ringMode = visible ? RING_MODES[shownPhase] : 'hidden';
  const speakerWaves = speakerWavesOf(ringMode, ringReady && !reducedMotion);
  const handleMainPress = isSpinner ? undefined : mainHandlers[action];

  if (!visible && !mounted) return null;

  return (
    <Reanimated.View
      ref={shellRef}
      collapsable={false}
      style={[
        styles.shell,
        { maxWidth: maxPillWidth },
        { top: offset, right: space.four + trailingInset },
        presenceStyle,
      ]}
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
      testID="read-aloud-control-shell"
    >
      <Glass
        active={false}
        radius={PILL_HEIGHT / 2}
        style={styles.pill}
        testID="read-aloud-control-pill"
      >
        <View
          pointerEvents="none"
          style={styles.backing}
          testID="read-aloud-control-backing"
        />
        <View
          pointerEvents="none"
          style={styles.frame}
          testID="read-aloud-control-frame"
        />
        <PillProgressTrack
          fillFraction={fillFractionOf(
            fillSource,
            playbackFraction,
            downloadProgress
          )}
          fillTone={FILL_TONES[shownPhase]}
          sweeping={visible && SHOWS_SWEEP[shownPhase]}
        />
        <Pressable
          style={({ pressed }) => [
            styles.main,
            pressed && !isSpinner && pressedOpacity,
          ]}
          onPress={handleMainPress}
          disabled={isSpinner}
          accessibilityRole="button"
          accessibilityLabel={PILL_MAIN_LABELS[shownPhase]}
          accessibilityValue={{ text: PILL_SPOKEN_STATUS[shownPhase](clock) }}
          testID="read-aloud-control-toggle"
        >
          <PillSpeaker waves={speakerWaves} />
          <PillStatus
            text={PILL_STATUS[shownPhase](clock)}
            detail={PILL_STATUS_DETAIL[shownPhase](clock)}
            kind={STATUS_KIND[shownPhase]}
          />
          <Text
            style={styles.announcer}
            accessibilityLiveRegion="polite"
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            testID="read-aloud-control-announcer"
          >
            {PILL_PHASE_ANNOUNCEMENTS[shownPhase]}
          </Text>
          <View style={styles.segment}>
            <PillActionIcon action={action} />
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
          accessibilityLabel={PILL_CLOSE_LABELS[shownPhase]}
          testID="read-aloud-control-stop"
        >
          <CloseIcon
            width={CLOSE_ICON_SIZE}
            height={CLOSE_ICON_SIZE}
            style={styles.icon}
          />
        </Pressable>
      </Glass>
      <PillGlowRing
        mode={ringMode}
        pillRef={shellRef}
        maxPillWidth={maxPillWidth}
        onReady={handleRingReady}
      />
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
    backing: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      borderRadius: PILL_HEIGHT / 2,
      borderCurve: 'continuous',
      backgroundColor: theme.bg.popover,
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
  });
