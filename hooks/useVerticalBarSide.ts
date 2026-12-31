import { useMemo } from 'react';
import { Dimensions, Platform, useWindowDimensions } from 'react-native';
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
  if (frame.x <= EDGE_TOLERANCE) return 'left';
  if (frame.x + frame.width >= windowWidth - EDGE_TOLERANCE) return 'right';
  return null;
};

const spansTheInset = (frame: Frame, inset: number) =>
  inset > 0 && Math.abs(frame.width - inset) <= EDGE_TOLERANCE;

export const verticalBarSide = (
  occlusions: readonly Frame[],
  windowWidth: number,
  sides: { left: number; right: number }
): VerticalBarSide | null => {
  for (const frame of occlusions) {
    const side = sideOfStatusRail(frame, windowWidth);
    if (side && spansTheInset(frame, sides[side])) return side;
  }
  return null;
};

export const railOfSplitPaneAwayFromStatusRail = (
  windowWidth: number,
  screenWidth: number,
  isPad: boolean
): VerticalBarSide | null =>
  !isPad && windowWidth < screenWidth - EDGE_TOLERANCE ? 'left' : null;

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
    return (
      verticalBarSide(occlusions, width, sides) ??
      screenBarSide ??
      railOfSplitPaneAwayFromStatusRail(
        width,
        Dimensions.get('screen').width,
        Platform.isPad
      )
    );
  }, [regions, width, sides, screenBarSide]);
}
