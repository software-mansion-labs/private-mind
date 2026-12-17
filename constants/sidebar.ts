import { Easing } from 'react-native-reanimated';

export const SIDEBAR_MIN_CONTENT_WIDTH = 800;
export const SIDEBAR_WIDTH = 320;
export const SIDEBAR_MIN_WIDTH = 260;
export const SIDEBAR_TOGGLE_SIZE = 44;
export const SIDEBAR_TOGGLE_MARGIN = 16;
export const SIDEBAR_TOGGLE_GAP = 8;
export const SIDEBAR_RAIL_WIDTH =
  SIDEBAR_TOGGLE_SIZE + SIDEBAR_TOGGLE_MARGIN * 2;
export const SIDEBAR_SLIDE_MS = 300;
export const SIDEBAR_LONGEST_STEP_MS = 50;
export const SIDEBAR_EASING = Easing.inOut(Easing.cubic);

interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SidebarLayout {
  available: boolean;
  width: number;
  listWidth: number;
  foldInset: number;
}

const columnFold = (divisions: readonly Frame[], windowWidth: number) =>
  divisions.find(
    (frame) =>
      frame.height > frame.width &&
      frame.x >= SIDEBAR_MIN_WIDTH &&
      frame.x + frame.width <= windowWidth - SIDEBAR_MIN_WIDTH
  );

export const sidebarLayout = (
  windowWidth: number,
  sides: { left: number; right: number },
  divisions: readonly Frame[]
): SidebarLayout => {
  const available =
    windowWidth - sides.left - sides.right >= SIDEBAR_MIN_CONTENT_WIDTH;
  const fold = columnFold(divisions, windowWidth);
  if (fold) {
    const foldInset = fold.width / 2;
    return {
      available,
      width: fold.x + foldInset,
      listWidth: fold.x - sides.left,
      foldInset,
    };
  }
  const width = Math.max(SIDEBAR_WIDTH, sides.left + SIDEBAR_MIN_WIDTH);
  return {
    available,
    width,
    listWidth: width - sides.left,
    foldInset: 0,
  };
};

export const widthMirroringRail = (
  layout: SidebarLayout,
  sides: { left: number; right: number }
) =>
  layout.available
    ? Math.max(0, sides.left + SIDEBAR_RAIL_WIDTH - sides.right)
    : 0;

export const paneOffset = (
  layout: SidebarLayout,
  hidden: boolean,
  leadingInset: number
) => {
  if (!layout.available) return 0;
  return hidden
    ? leadingInset + SIDEBAR_RAIL_WIDTH
    : layout.width + layout.foldInset;
};
