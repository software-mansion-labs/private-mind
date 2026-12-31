import { space } from './design-system';
import {
  centredWithin,
  DEFAULT_FOLD_SIDE,
  spanClearOfFold,
  type FoldSide,
  type Frame,
} from './fold';

export const BACKDROP_CLOSE_FADE = 120;

export const SHEET_RADIUS = 24;
export const SHEET_HANDLE_PADDING = space.twoHalf;
export const SHEET_HANDLE_INDICATOR_WIDTH = 36;
export const SHEET_HANDLE_INDICATOR_HEIGHT = 5;
export const SHEET_HANDLE_HEIGHT =
  SHEET_HANDLE_PADDING * 2 + SHEET_HANDLE_INDICATOR_HEIGHT;

export const REGULAR_WIDTH_SHEET_MAX = 540;

export const sheetSideMargins = (
  windowWidth: number,
  sides: { left: number; right: number },
  divisions: readonly Frame[] = [],
  side: FoldSide = DEFAULT_FOLD_SIDE,
  maxWidth = REGULAR_WIDTH_SHEET_MAX
) => {
  const span = centredWithin(
    spanClearOfFold(windowWidth, sides, divisions, side),
    maxWidth
  );
  return { marginLeft: span.from, marginRight: windowWidth - span.to };
};
