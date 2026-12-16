import {
  REGULAR_WIDTH_SHEET_MAX,
  sheetSideMargins,
} from '../constants/bottom-sheet';

const NO_INSETS = { left: 0, right: 0 };
const DUO_RAIL = { left: 0, right: 84 };
const DUO_FOLD = { x: 455.5, y: 0, width: 40, height: 669 };

const sheetSpan = (
  windowWidth: number,
  margins: { marginLeft: number; marginRight: number }
) => ({
  from: margins.marginLeft,
  to: windowWidth - margins.marginRight,
});

describe('sheetSideMargins', () => {
  it('fills a phone from edge to edge', () => {
    expect(sheetSideMargins(402, NO_INSETS)).toEqual({
      marginLeft: 0,
      marginRight: 0,
    });
  });

  it('centres a capped sheet beside the rail on the flat open Duo', () => {
    const { from, to } = sheetSpan(951, sheetSideMargins(951, DUO_RAIL));
    expect(to - from).toBe(REGULAR_WIDTH_SHEET_MAX);
    expect(from).toBe(951 - 84 - to);
  });

  it('lands on one side of the fold on the half-open Duo', () => {
    const { from, to } = sheetSpan(
      951,
      sheetSideMargins(951, DUO_RAIL, [DUO_FOLD])
    );
    expect(from).toBe(DUO_FOLD.x + DUO_FOLD.width);
    expect(to).toBe(951 - 84);
  });

  it('takes the left half when asked to', () => {
    const { from, to } = sheetSpan(
      951,
      sheetSideMargins(951, DUO_RAIL, [DUO_FOLD], 'left')
    );
    expect(from).toBe(0);
    expect(to).toBe(DUO_FOLD.x);
  });

  it('stays clear of the rail when the rail is on the left', () => {
    const railOnLeft = { left: 84, right: 0 };
    const { from, to } = sheetSpan(
      951,
      sheetSideMargins(951, railOnLeft, [DUO_FOLD])
    );
    expect(from).toBe(DUO_FOLD.x + DUO_FOLD.width);
    expect(to).toBe(951);
  });

  it('stays centred over a horizontal fold, which leaves no column to pick', () => {
    const fold = { x: 0, y: 455.5, width: 669, height: 40 };
    expect(sheetSideMargins(669, NO_INSETS, [fold])).toEqual(
      sheetSideMargins(669, NO_INSETS)
    );
  });

  it('caps the sheet inside a column wider than the cap', () => {
    const fold = { x: 580, y: 0, width: 40, height: 900 };
    const { from, to } = sheetSpan(
      1240,
      sheetSideMargins(1240, NO_INSETS, [fold])
    );
    expect(to - from).toBe(REGULAR_WIDTH_SHEET_MAX);
    expect(from).toBeGreaterThan(fold.x + fold.width);
  });
});
