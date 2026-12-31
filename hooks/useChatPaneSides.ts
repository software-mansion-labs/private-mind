import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  paneOffset,
  widthMirroringRail,
  sidebarLayout,
} from '../constants/sidebar';
import { useSidebarStore } from '../store/sidebarStore';
import { useFoldDivisions } from './useFoldDivisions';
import { useModalCoversTheChat } from './useModalCoversTheChat';

const WINDOW_WIDE = { left: 0, right: 0 };

export function useChatPaneSides() {
  const { width: windowWidth } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const divisions = useFoldDivisions();
  const sidebarHidden = useSidebarStore((state) => state.hidden);
  const modalCoversTheChat = useModalCoversTheChat();

  return useMemo(() => {
    if (modalCoversTheChat) return WINDOW_WIDE;
    const sides = { left, right };
    const layout = sidebarLayout(windowWidth, sides, divisions);
    return {
      left: paneOffset(layout, sidebarHidden, left),
      right: sidebarHidden ? widthMirroringRail(layout, sides) : 0,
    };
  }, [modalCoversTheChat, divisions, windowWidth, left, right, sidebarHidden]);
}
