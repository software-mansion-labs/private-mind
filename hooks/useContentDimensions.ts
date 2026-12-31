import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUsedSideInsets } from '../components/safe-area/SideSafeArea';
import { widthBetweenSideInsets } from '../components/safe-area/insets';

export function useContentDimensions() {
  const window = useWindowDimensions();
  const remaining = useSafeAreaInsets();
  const used = useUsedSideInsets();
  return useMemo(
    () => ({
      ...window,
      width: widthBetweenSideInsets(window.width, used, remaining),
    }),
    [window, used, remaining]
  );
}
