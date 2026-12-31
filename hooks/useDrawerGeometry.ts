import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDrawerWidth } from '../constants/drawer-layout';
import { useContentDimensions } from './useContentDimensions';
import { useSidebar } from '../components/drawer/SidebarContext';
import { useVerticalBarSide } from './useVerticalBarSide';

export function useDrawerGeometry() {
  const { width: windowWidth } = useWindowDimensions();
  const { width: contentWidth } = useContentDimensions();
  const { left: leadingInset } = useSafeAreaInsets();
  const sidebar = useSidebar();
  const besideStatusRail = useVerticalBarSide() !== null;
  return useMemo(() => {
    if (sidebar.available) {
      const sidebarList = sidebar.listWidth;
      return {
        windowWidth,
        contentWidth: sidebarList,
        listWidth: sidebarList,
        leadingInset,
        panelWidth: sidebar.width,
      };
    }
    const listWidth = getDrawerWidth(contentWidth, besideStatusRail);
    return {
      windowWidth,
      contentWidth,
      listWidth,
      leadingInset,
      panelWidth: listWidth + leadingInset,
    };
  }, [
    besideStatusRail,
    windowWidth,
    contentWidth,
    leadingInset,
    sidebar.available,
    sidebar.width,
    sidebar.listWidth,
  ]);
}
