import type { EdgeInsets } from 'react-native-safe-area-context';

export const TOP_INSET_FLOOR = 20;

export interface SideInsets {
  left: number;
  right: number;
}

export const NO_SIDE_INSETS: SideInsets = { left: 0, right: 0 };

export const withTopInsetFloor = (insets: EdgeInsets): EdgeInsets =>
  insets.top >= TOP_INSET_FLOOR ? insets : { ...insets, top: TOP_INSET_FLOOR };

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
