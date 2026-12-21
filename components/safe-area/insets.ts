import type { EdgeInsets } from 'react-native-safe-area-context';

export const TOP_INSET_FLOOR = 20;

export interface SideInsets {
  left: number;
  right: number;
}

export const NO_SIDE_INSETS: SideInsets = { left: 0, right: 0 };

const INSET_MEASUREMENT_NOISE = 0.5;

export const insetsMoved = (from: EdgeInsets, to: EdgeInsets) =>
  (['top', 'right', 'bottom', 'left'] as const).some(
    (edge) => Math.abs(from[edge] - to[edge]) >= INSET_MEASUREMENT_NOISE
  );

export const withTopInsetFloor = (insets: EdgeInsets): EdgeInsets =>
  insets.top >= TOP_INSET_FLOOR ? insets : { ...insets, top: TOP_INSET_FLOOR };

export const shiftBelowNotices = (
  noticesPush: number,
  deviceTopInset: number
) => (noticesPush > 0 ? noticesPush + deviceTopInset : 0);

export const withoutSideInsets = (insets: EdgeInsets): EdgeInsets => ({
  ...insets,
  left: 0,
  right: 0,
});

export const addSideInsets = (a: SideInsets, b: SideInsets): SideInsets => ({
  left: a.left + b.left,
  right: a.right + b.right,
});

export const widthBetweenSideInsets = (width: number, ...sides: SideInsets[]) =>
  sides.reduce((rest, side) => rest - side.left - side.right, width);

export const sideInsetsStillReturning = (
  held: SideInsets,
  measured: SideInsets
) =>
  measured.left < held.left - INSET_MEASUREMENT_NOISE ||
  measured.right < held.right - INSET_MEASUREMENT_NOISE;

export const withWiderSideInsets = (
  insets: EdgeInsets,
  sides: SideInsets
): EdgeInsets => ({
  ...insets,
  left: Math.max(insets.left, sides.left),
  right: Math.max(insets.right, sides.right),
});

export const sideOnlyTheScreenInsets = (
  window: SideInsets,
  screen: SideInsets
): 'left' | 'right' | null => {
  if (screen.left > window.left) return 'left';
  if (screen.right > window.right) return 'right';
  return null;
};

export const contentCentreX = (windowWidth: number, sides: SideInsets) =>
  sides.left + (windowWidth - sides.left - sides.right) / 2;

export const MAX_HEADING_FOLLOW = 48;

export const headingOffsetToTitle = (
  titleCentreX: number,
  contentCentre: number
) => {
  const offset = titleCentreX - contentCentre;
  return Math.abs(offset) <= MAX_HEADING_FOLLOW ? offset : 0;
};
