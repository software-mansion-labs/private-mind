import { useMemo } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { useReservedRegions } from 'react-native-reserved-regions';
import { useWindowSideInsets } from '../components/safe-area/SideSafeArea';
import { useScreenBarSide } from '../components/safe-area/ScreenSideInsets';

type VerticalBarSide = 'left' | 'right';

interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

const EDGE_TOLERANCE = 1;

const sideOfStatusRail = (
  frame: Frame,
  windowWidth: number
): VerticalBarSide | null => {
  const fromTop = frame.y <= EDGE_TOLERANCE;
  const upright = frame.height > frame.width;
  if (!fromTop || !upright) return null;
  if (frame.x <= EDGE_TOLERANCE) return 'left';
  if (frame.x + frame.width >= windowWidth - EDGE_TOLERANCE) return 'right';
  return null;
};

export const verticalBarSide = (
  occlusions: readonly Frame[],
  windowWidth: number,
  sides: { left: number; right: number }
): VerticalBarSide | null => {
  for (const frame of occlusions) {
    const side = sideOfStatusRail(frame, windowWidth);
    if (side && sides[side] > 0) return side;
  }
  return null;
};

export function useVerticalBarSide(): VerticalBarSide | null {
  const regions = useReservedRegions();
  const { width } = useWindowDimensions();
  const sides = useWindowSideInsets();
  const screenBarSide = useScreenBarSide();
  return useMemo(() => {
    if (Platform.OS !== 'ios') return null;
    const occlusions = regions
      .filter((region) => region.kind === 'occlusion')
      .map((region) => region.frame);
    return verticalBarSide(occlusions, width, sides) ?? screenBarSide;
  }, [regions, width, sides, screenBarSide]);
}
