import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { drawerTopRow } from '../constants/drawer-layout';
import { useOcclusions } from './useStatusCorner';

export function useDrawerTopRow() {
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const occlusions = useOcclusions();
  return useMemo(
    () => drawerTopRow(top, occlusions, width),
    [occlusions, top, width]
  );
}
