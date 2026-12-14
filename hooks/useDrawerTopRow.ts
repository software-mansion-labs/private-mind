import { useMemo } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReservedRegions } from 'react-native-reserved-regions';
import { drawerTopRow, statusCornerOf } from '../constants/drawer-layout';

export function useDrawerTopRow() {
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const regions = useReservedRegions();

  return useMemo(() => {
    const occlusions = regions
      .filter((region) => region.kind === 'occlusion')
      .map((region) => region.frame);
    const statusCorner =
      Platform.OS === 'ios' ? statusCornerOf(occlusions, width, top) : null;
    return drawerTopRow(top, statusCorner);
  }, [regions, top, width]);
}
