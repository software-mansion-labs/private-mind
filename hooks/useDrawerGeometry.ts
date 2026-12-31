import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDrawerWidth } from '../constants/drawer-layout';
import { useContentDimensions } from './useContentDimensions';

export function useDrawerGeometry() {
  const { width: windowWidth } = useWindowDimensions();
  const { width: contentWidth } = useContentDimensions();
  const { left: leadingInset } = useSafeAreaInsets();
  return useMemo(() => {
    const listWidth = getDrawerWidth(contentWidth);
    return {
      windowWidth,
      contentWidth,
      listWidth,
      leadingInset,
      panelWidth: listWidth + leadingInset,
    };
  }, [windowWidth, contentWidth, leadingInset]);
}
