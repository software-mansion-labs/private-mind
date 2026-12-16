export type FoldSide = 'left' | 'right';

export const DEFAULT_FOLD_SIDE: FoldSide = 'right';

export const SYSTEM_MODAL_FOLD_SIDE: FoldSide = 'left';

export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Span {
  from: number;
  to: number;
}

interface SideInsets {
  left: number;
  right: number;
}

export const columnFold = (divisions: readonly Frame[], windowWidth: number) =>
  divisions.find(
    (frame) =>
      frame.height > frame.width &&
      frame.x > 0 &&
      frame.x + frame.width < windowWidth
  );

const spanBetweenInsets = (windowWidth: number, sides: SideInsets): Span => ({
  from: sides.left,
  to: windowWidth - sides.right,
});

export const spanBesideFold = (
  fold: Frame,
  side: FoldSide,
  windowWidth: number,
  sides: SideInsets
): Span =>
  side === 'left'
    ? { from: sides.left, to: Math.max(sides.left, fold.x) }
    : {
        from: Math.max(sides.left, fold.x + fold.width),
        to: windowWidth - sides.right,
      };

export const spanClearOfFold = (
  windowWidth: number,
  sides: SideInsets,
  divisions: readonly Frame[],
  side: FoldSide = DEFAULT_FOLD_SIDE
): Span => {
  const fold = columnFold(divisions, windowWidth);
  return fold
    ? spanBesideFold(fold, side, windowWidth, sides)
    : spanBetweenInsets(windowWidth, sides);
};

export const centredWithin = (span: Span, maxWidth: number): Span => {
  const extra = Math.max(0, (span.to - span.from - maxWidth) / 2);
  return { from: span.from + extra, to: span.to - extra };
};
