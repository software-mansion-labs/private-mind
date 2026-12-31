import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const hasWindowControls = Platform.OS === 'ios' && Platform.isPad;

export const useWindowControlsInset = (): number => {
  const { left } = useSafeAreaInsets();
  const { left: leftBesideCornerControls } = useSafeAreaInsets({
    cornerAdaptation: 'horizontal',
  });
  return hasWindowControls ? Math.max(leftBesideCornerControls - left, 0) : 0;
};
