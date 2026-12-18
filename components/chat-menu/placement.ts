import { PopoverAnchor, POPOVER_WIDTH } from '../menu/Popover';
import { NO_SIDE_INSETS, type SideInsets } from '../safe-area/insets';

export const MENU_GAP = 8;
export const MENU_GUTTER = 16;

export interface MenuTarget {
  x: number;
  y: number;
  width: number;
  height: number;
  align: 'start' | 'center';
}

export type MenuSide = 'below' | 'above';

export interface MenuPlacement {
  target: MenuTarget;
  side: MenuSide;
}

interface Size {
  width: number;
  height: number;
}

interface VerticalInsets {
  top: number;
  bottom: number;
}

export const chooseSide = (
  target: MenuTarget,
  windowHeight: number,
  insets: VerticalInsets
): MenuSide => {
  const spaceAbove = target.y - insets.top;
  const spaceBelow = windowHeight - insets.bottom - (target.y + target.height);
  return spaceBelow >= spaceAbove ? 'below' : 'above';
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const menuLeft = (
  target: MenuTarget,
  windowWidth: number,
  sides: SideInsets
) => {
  const preferred =
    target.align === 'center'
      ? target.x + (target.width - POPOVER_WIDTH) / 2
      : target.x;
  const leftmost = MENU_GUTTER + sides.left;
  const rightmost = windowWidth - sides.right - POPOVER_WIDTH - MENU_GUTTER;
  return clamp(preferred, leftmost, Math.max(leftmost, rightmost));
};

export const menuAnchor = (
  { target, side }: MenuPlacement,
  window: Size,
  keyboardHeight: number,
  menuHeight: number,
  topLimit = 0,
  sides: SideInsets = NO_SIDE_INSETS
): PopoverAnchor => {
  const left = menuLeft(target, window.width, sides);
  const liftsOverKeyboard = keyboardHeight > 0 && menuHeight > 0;

  if (side === 'above') {
    const bottom = window.height - target.y + MENU_GAP;
    if (keyboardHeight <= 0) return { bottom, left };
    const clearOfKeyboard = keyboardHeight + MENU_GAP;
    const highestBottom =
      menuHeight > 0 ? window.height - topLimit - menuHeight : clearOfKeyboard;
    return {
      bottom: Math.max(bottom, Math.min(clearOfKeyboard, highestBottom)),
      left,
    };
  }

  const top = target.y + target.height + MENU_GAP;
  if (!liftsOverKeyboard) return { top, left };
  const lowestTop = window.height - keyboardHeight - MENU_GAP - menuHeight;
  return {
    top: Math.min(top, Math.max(lowestTop, topLimit)),
    left,
  };
};
