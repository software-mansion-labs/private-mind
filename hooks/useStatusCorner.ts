import { useMemo } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReservedRegions } from 'react-native-reserved-regions';
import { statusCornerOf } from '../constants/drawer-layout';

export function useStatusCorner() {
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const regions = useReservedRegions();

  return useMemo(() => {
    if (Platform.OS !== 'ios') return null;
    const occlusions = regions
      .filter((region) => region.kind === 'occlusion')
      .map((region) => region.frame);
    return statusCornerOf(occlusions, width, top);
  }, [regions, top, width]);
}
