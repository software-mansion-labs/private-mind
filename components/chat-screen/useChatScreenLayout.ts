import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { useWindowDimensions, type ViewInstance } from 'react-native';
import { useAnimatedStyle } from 'react-native-reanimated';
import {
  USER_ACTION_MENU_OFFSET,
  USER_MESSAGE_BOTTOM_SPACING,
} from '../../constants/chat-screen';
import type { UserMessageActionMenuState } from './Messages';
import { useChatBackdrop } from './ChatBackdrop';

interface UseChatScreenLayoutOptions {
  isEmpty: boolean;
  headerTitleBottom?: number;
  headerHeight: number;
}

const SIDEWAYS_SETTLE_MS = 150;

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

  const { gradientProgress, showGradient, setBehindNewChat } =
    useChatBackdrop();
  useEffect(() => setBehindNewChat(isEmpty), [isEmpty, setBehindNewChat]);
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
    topFadeStyle,
    showGradient,
    fadeBottom,
    topFadeAnchor,
  };
};
