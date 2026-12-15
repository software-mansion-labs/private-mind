import { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { drawerTopRow } from '../constants/drawer-layout';
import { useStatusCorner } from './useStatusCorner';

export function useDrawerTopRow() {
  const { top } = useSafeAreaInsets();
  const statusCorner = useStatusCorner();
  return useMemo(() => drawerTopRow(top, statusCorner), [top, statusCorner]);
}
