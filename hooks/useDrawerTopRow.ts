import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { drawerTopRow } from '../constants/drawer-layout';
import { useOcclusions } from './useStatusCorner';
import { useNoticesPush } from '../components/notices/AppNotices';

export function useDrawerTopRow() {
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const occlusions = useOcclusions();
  const noticesPush = useNoticesPush();
  return useMemo(
    () => drawerTopRow(top, occlusions, width, noticesPush),
    [occlusions, top, width, noticesPush]
  );
}
