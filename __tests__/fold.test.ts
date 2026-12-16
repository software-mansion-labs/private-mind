import {
  centredWithin,
  columnFold,
  spanBesideFold,
  spanClearOfFold,
} from '../constants/fold';

const DUO_RAIL = { left: 0, right: 84 };
const DUO_FOLD = { x: 455.5, y: 0, width: 40, height: 669 };

describe('columnFold', () => {
  it('finds the fold that splits the half-open Duo into two columns', () => {
    expect(columnFold([DUO_FOLD], 951)).toBe(DUO_FOLD);
  });

  it('ignores a horizontal fold, which leaves no side to pick', () => {
    const fold = { x: 0, y: 455.5, width: 669, height: 40 };
    expect(columnFold([fold], 669)).toBeUndefined();
  });

  it('ignores a fold at the window edge, as beside a Split View window', () => {
    expect(columnFold([{ ...DUO_FOLD, x: 469 }], 469)).toBeUndefined();
  });
});

describe('spanBesideFold', () => {
  it('runs the left half from the window edge to the fold', () => {
    expect(spanBesideFold(DUO_FOLD, 'left', 951, DUO_RAIL)).toEqual({
      from: 0,
      to: 455.5,
    });
  });

  it('runs the right half from the fold to the rail', () => {
    expect(spanBesideFold(DUO_FOLD, 'right', 951, DUO_RAIL)).toEqual({
      from: 495.5,
      to: 951 - 84,
    });
  });

  it('keeps the left half clear of a rail on the left', () => {
    const railOnLeft = { left: 84, right: 0 };
    expect(spanBesideFold(DUO_FOLD, 'left', 951, railOnLeft).from).toBe(84);
  });
});

describe('spanClearOfFold', () => {
  it('uses the whole window between the insets when the device is flat', () => {
    expect(spanClearOfFold(951, DUO_RAIL, [])).toEqual({ from: 0, to: 867 });
  });

  it('falls on the right half when nothing says otherwise', () => {
    expect(spanClearOfFold(951, DUO_RAIL, [DUO_FOLD]).from).toBe(495.5);
  });
});

describe('centredWithin', () => {
  it('fills a span narrower than the cap', () => {
    expect(centredWithin({ from: 0, to: 402 }, 540)).toEqual({
      from: 0,
      to: 402,
    });
  });

  it('centres a capped width in a wider span', () => {
    expect(centredWithin({ from: 0, to: 867 }, 540)).toEqual({
      from: 163.5,
      to: 703.5,
    });
  });
});
