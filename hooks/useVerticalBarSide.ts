import { Platform } from 'react-native';
import { useVerticalBarEdgeIOS } from 'expo-status-bar';
import { useWindowSideInsets } from '../components/safe-area/SideSafeArea';

type VerticalBarSide = 'left' | 'right';

export const verticalBarSide = (
  edge: 'leading' | 'trailing' | null,
  sides: { left: number; right: number }
): VerticalBarSide | null => {
  if (!edge) return null;
  if (sides.right > 0 && sides.right >= sides.left) return 'right';
  if (sides.left > 0) return 'left';
  return null;
};

export function useVerticalBarSide(): VerticalBarSide | null {
  const edge = useVerticalBarEdgeIOS();
  const sides = useWindowSideInsets();
  return Platform.OS === 'ios' ? verticalBarSide(edge, sides) : null;
}
