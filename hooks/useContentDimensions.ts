import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUsedSideInsets } from '../components/safe-area/SideSafeArea';
import { widthBetweenSideInsets } from '../components/safe-area/insets';
import { useScreenWidth } from '../components/drawer/SidebarContext';

export function useContentDimensions() {
  const window = useWindowDimensions();
  const remaining = useSafeAreaInsets();
  const used = useUsedSideInsets();
  const { width: screenWidth } = useScreenWidth();
  return useMemo(
    () => ({
      ...window,
      width: widthBetweenSideInsets(screenWidth, used, remaining),
    }),
    [window, screenWidth, used, remaining]
  );
}
