import { useMemo } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReservedRegions } from 'react-native-reserved-regions';
import { topInsetSource } from '../constants/drawer-layout';

export function useOcclusions() {
  const regions = useReservedRegions();
  return useMemo(
    () =>
      Platform.OS === 'ios'
        ? regions
            .filter((region) => region.kind === 'occlusion')
            .map((region) => region.frame)
        : [],
    [regions]
  );
}

export function useStatusCorner() {
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const occlusions = useOcclusions();
  return useMemo(
    () => topInsetSource(occlusions, width, top),
    [occlusions, top, width]
  );
}
