import {
  DRAWER_SEARCH_BAR_HEIGHT,
  drawerTopRow,
  getDrawerTopPadding,
  topInsetSource,
} from '../constants/drawer-layout';

const OPEN_PORTRAIT_WIDTH = 669;
const OPEN_PORTRAIT_STATUS = { x: 525, y: 0, width: 144, height: 82 };
const FOLDED_STATUS_RAIL = { x: 382, y: 0, width: 84, height: 174 };
const FOLDED_CAMERA = { x: 399.7, y: 29.3, width: 37, height: 37 };
const DYNAMIC_ISLAND = { x: 138, y: 11, width: 126, height: 37 };

describe('topInsetSource', () => {
  it('finds the status block that sets the top inset', () => {
    expect(
      topInsetSource([OPEN_PORTRAIT_STATUS], OPEN_PORTRAIT_WIDTH, 82)
    ).toBe(OPEN_PORTRAIT_STATUS);
  });

  it('finds it on either side, wherever a device puts it', () => {
    const leftCorner = { x: 0, y: 0, width: 144, height: 82 };
    expect(topInsetSource([leftCorner], OPEN_PORTRAIT_WIDTH, 82)).toBe(
      leftCorner
    );
  });

  it('ignores the folded rail, which does not set the top inset', () => {
    expect(
      topInsetSource([FOLDED_CAMERA, FOLDED_STATUS_RAIL], 466, 20)
    ).toBeNull();
  });

  it('ignores a Dynamic Island, which floats below the top edge', () => {
    expect(topInsetSource([DYNAMIC_ISLAND], 402, 62)).toBeNull();
  });
});

describe('drawerTopRow', () => {
  it('lifts the search row beside the block that sets the top inset', () => {
    const row = drawerTopRow(82, [OPEN_PORTRAIT_STATUS], OPEN_PORTRAIT_WIDTH);
    expect(row.topPadding).toBe((82 - DRAWER_SEARCH_BAR_HEIGHT) / 2);
    expect(row.headerHeight).toBe(row.topPadding + DRAWER_SEARCH_BAR_HEIGHT);
  });

  it('ends the search field before any reserved region in its row', () => {
    expect(
      drawerTopRow(82, [OPEN_PORTRAIT_STATUS], OPEN_PORTRAIT_WIDTH).trailingEdge
    ).toBe(525);
  });

  it('ends it before the folded rail too, since the rail shares the row', () => {
    expect(
      drawerTopRow(20, [FOLDED_CAMERA, FOLDED_STATUS_RAIL], 466).trailingEdge
    ).toBe(382);
  });

  it('ignores regions above or below the row', () => {
    const belowRow = { x: 600, y: 300, width: 60, height: 60 };
    expect(drawerTopRow(62, [belowRow], OPEN_PORTRAIT_WIDTH)).toEqual({
      topPadding: getDrawerTopPadding(62),
      headerHeight: getDrawerTopPadding(62) + DRAWER_SEARCH_BAR_HEIGHT,
      trailingEdge: null,
    });
  });
});

describe('drawerTopRow under a notice', () => {
  const NOTICES_PUSH = 92;

  it('moves down by exactly what the notices push, staying beside the header', () => {
    const resting = drawerTopRow(20, [], 951);
    const pushed = drawerTopRow(20 + NOTICES_PUSH, [], 951, NOTICES_PUSH);

    expect(pushed.topPadding).toBe(resting.topPadding + NOTICES_PUSH);
    expect(pushed.headerHeight).toBe(resting.headerHeight + NOTICES_PUSH);
  });

  it('no longer makes room for the status corner it has moved below', () => {
    const pushed = drawerTopRow(
      82 + NOTICES_PUSH,
      [OPEN_PORTRAIT_STATUS],
      OPEN_PORTRAIT_WIDTH,
      NOTICES_PUSH
    );

    expect(pushed.trailingEdge).toBeNull();
  });
});
