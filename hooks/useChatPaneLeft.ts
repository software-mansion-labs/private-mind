import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { paneOffset, sidebarLayout } from '../constants/sidebar';
import { useSidebarStore } from '../store/sidebarStore';
import { useFoldDivisions } from './useFoldDivisions';
import { useModalCoversTheChat } from './useModalCoversTheChat';

export function useChatPaneLeft() {
  const { width: windowWidth } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const divisions = useFoldDivisions();
  const sidebarHidden = useSidebarStore((state) => state.hidden);
  const modalCoversTheChat = useModalCoversTheChat();

  return useMemo(() => {
    if (modalCoversTheChat) return 0;
    const layout = sidebarLayout(windowWidth, { left, right }, divisions);
    return paneOffset(layout, sidebarHidden, left);
  }, [modalCoversTheChat, divisions, windowWidth, left, right, sidebarHidden]);
}
