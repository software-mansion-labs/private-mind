import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { useWindowDimensions, type ViewInstance } from 'react-native';
import {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  USER_ACTION_MENU_OFFSET,
  USER_MESSAGE_BOTTOM_SPACING,
} from '../../constants/chat-screen';
import type { UserMessageActionMenuState } from './Messages';
import {
  GRADIENT_EXIT_MS,
  gradientRunMs,
  carriedGradientProgress,
  startGradientRun,
} from './gradientHandoff';

interface UseChatScreenLayoutOptions {
  isEmpty: boolean;
  headerTitleBottom?: number;
  headerHeight: number;
}

const GRADIENT_UNMOUNT_SLACK_MS = 100;
const SIDEWAYS_SETTLE_MS = 150;
const GRADIENT_DRIFT_PX = 28;
const GRADIENT_ENTER_SCALE = 1.05;

let lastRootFrame = { x: 0, y: 0, height: 0 };

export const useChatScreenLayout = ({
  isEmpty,
  headerTitleBottom,
  headerHeight,
}: UseChatScreenLayoutOptions) => {
  const rootRef = useRef<ViewInstance>(null);
  const [rootFrame, setRootFrame] = useState(lastRootFrame);
  const [userActionMenu, setUserActionMenu] =
    useState<UserMessageActionMenuState>({ isOpen: false });
  const { width: windowWidth } = useWindowDimensions();

  const sidewaysSettle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (sidewaysSettle.current) clearTimeout(sidewaysSettle.current);
    },
    []
  );

  const handleRootLayout = useCallback(() => {
    rootRef.current?.measureInWindow((x, y, _width, height) => {
      lastRootFrame = { x, y, height };
      if (sidewaysSettle.current) clearTimeout(sidewaysSettle.current);
      setRootFrame((current) =>
        current.y === y && current.height === height
          ? current
          : { x, y, height }
      );
      sidewaysSettle.current = setTimeout(
        () =>
          setRootFrame((current) =>
            current.x === x ? current : { ...current, x }
          ),
        SIDEWAYS_SETTLE_MS
      );
    });
  }, []);

  const [initialGradientProgress] = useState(() =>
    carriedGradientProgress(isEmpty ? 1 : 0)
  );
  const gradientProgress = useSharedValue(initialGradientProgress);
  const [showGradient, setShowGradient] = useState(
    isEmpty || initialGradientProgress > 0
  );
  useEffect(() => {
    const target = isEmpty ? 1 : 0;
    startGradientRun(target);
    gradientProgress.set(
      withTiming(target, {
        duration: gradientRunMs(target),
        easing: Easing.out(Easing.cubic),
      })
    );
    if (isEmpty) {
      setShowGradient(true);
      return;
    }
    const timer = setTimeout(
      () => setShowGradient(false),
      GRADIENT_EXIT_MS + GRADIENT_UNMOUNT_SLACK_MS
    );
    return () => clearTimeout(timer);
  }, [isEmpty, gradientProgress]);
  const gradientStyle = useAnimatedStyle(() => ({
    opacity: gradientProgress.get(),
    transform: [
      { translateY: (1 - gradientProgress.get()) * GRADIENT_DRIFT_PX },
      {
        scale: interpolate(
          gradientProgress.get(),
          [0, 1],
          [GRADIENT_ENTER_SCALE, 1]
        ),
      },
    ],
  }));
  const topFadeStyle = useAnimatedStyle(() => ({
    opacity: gradientProgress.get(),
  }));

  const userActionMenuPosition = useMemo(() => {
    if (!userActionMenu.isOpen || !userActionMenu.anchor) return null;

    return {
      top:
        userActionMenu.anchor.y -
        rootFrame.y +
        userActionMenu.anchor.height -
        USER_MESSAGE_BOTTOM_SPACING +
        USER_ACTION_MENU_OFFSET,
      right: Math.max(
        16,
        windowWidth -
          rootFrame.x -
          (userActionMenu.anchor.x + userActionMenu.anchor.width)
      ),
    };
  }, [rootFrame.x, rootFrame.y, userActionMenu, windowWidth]);

  const fadeBottom =
    headerTitleBottom !== undefined
      ? headerTitleBottom - rootFrame.y
      : undefined;
  const topFadeAnchor = fadeBottom ?? headerHeight;
  return {
    rootRef,
    rootFrame,
    handleRootLayout,
    userActionMenu,
    setUserActionMenu,
    userActionMenuPosition,
    gradientStyle,
    topFadeStyle,
    showGradient,
    fadeBottom,
    topFadeAnchor,
  };
};
