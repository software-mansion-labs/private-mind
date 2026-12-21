import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { ReadAloudPhase } from '../../../store/readAloudStore';
import { PILL_PHASE_ANNOUNCEMENTS } from '../../../constants/copy/read-aloud';
import {
  SCROLL_BUTTON_ENTER_MS,
  SCROLL_BUTTON_EXIT_MS,
} from '../ScrollToLatestButton';

const HIDDEN_SCALE = 0.6;
const HIDDEN_DRIFT_PX = 10;
const ENTER_OVERSHOOT = 1.8;
const OPACITY_RAMP = 1.6;

export const usePillPresence = (visible: boolean, phase: ReadAloudPhase) => {
  const [lastVisiblePhase, setLastVisiblePhase] =
    useState<ReadAloudPhase>('speaking');
  const [mounted, setMounted] = useState(visible);
  const shownPhase = visible ? phase : lastVisiblePhase;

  useEffect(() => {
    if (visible) setLastVisiblePhase(phase);
  }, [visible, phase]);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !visible) return;
    AccessibilityInfo.announceForAccessibility(PILL_PHASE_ANNOUNCEMENTS[phase]);
  }, [visible, phase]);

  const shown = useSharedValue(visible ? 1 : 0);
  const leaving = useSharedValue(0);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      leaving.set(0);
      shown.set(
        withTiming(1, {
          duration: SCROLL_BUTTON_ENTER_MS,
          easing: Easing.out(Easing.back(ENTER_OVERSHOOT)),
        })
      );
      return;
    }
    leaving.set(1);
    shown.set(
      withTiming(
        0,
        { duration: SCROLL_BUTTON_EXIT_MS, easing: Easing.in(Easing.quad) },
        (finished) => {
          if (finished) scheduleOnRN(setMounted, false);
        }
      )
    );
  }, [leaving, shown, visible]);

  const presenceStyle = useAnimatedStyle(() => {
    const entrance = shown.get();
    const fadingOut = leaving.get() === 1;
    return {
      opacity: fadingOut ? Math.min(1, entrance * OPACITY_RAMP) : 1,
      transform: [
        {
          translateY: -interpolate(entrance, [0, 1], [HIDDEN_DRIFT_PX, 0]),
        },
        { scale: interpolate(entrance, [0, 1], [HIDDEN_SCALE, 1]) },
      ],
    };
  });

  return { mounted, shownPhase, presenceStyle };
};
