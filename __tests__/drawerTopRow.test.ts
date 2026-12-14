import {
  DRAWER_SEARCH_BAR_HEIGHT,
  drawerTopRow,
  getDrawerTopPadding,
  statusCornerOf,
} from '../constants/drawer-layout';

const OPEN_PORTRAIT_WIDTH = 669;
const OPEN_PORTRAIT_STATUS = { x: 525, y: 0, width: 144, height: 82 };
const FOLDED_STATUS_RAIL = { x: 382, y: 0, width: 84, height: 174 };
const FOLDED_CAMERA = { x: 399.7, y: 29.3, width: 37, height: 37 };
const DYNAMIC_ISLAND = { x: 138, y: 11, width: 126, height: 37 };

describe('statusCornerOf', () => {
  it('finds a status bar that fills only the top-right corner', () => {
    expect(
      statusCornerOf([OPEN_PORTRAIT_STATUS], OPEN_PORTRAIT_WIDTH, 82)
    ).toBe(OPEN_PORTRAIT_STATUS);
  });

  it('ignores the folded rail, which does not set the top inset', () => {
    expect(
      statusCornerOf([FOLDED_CAMERA, FOLDED_STATUS_RAIL], 466, 20)
    ).toBeNull();
  });

  it('ignores a Dynamic Island, which floats below the top edge', () => {
    expect(statusCornerOf([DYNAMIC_ISLAND], 402, 62)).toBeNull();
  });
});

describe('drawerTopRow', () => {
  it('centres the search row on the status corner', () => {
    const row = drawerTopRow(82, OPEN_PORTRAIT_STATUS);
    expect(row.topPadding).toBe((82 - DRAWER_SEARCH_BAR_HEIGHT) / 2);
    expect(row.headerHeight).toBe(row.topPadding + DRAWER_SEARCH_BAR_HEIGHT);
  });

  it('stops the search field where the status corner begins', () => {
    expect(drawerTopRow(82, OPEN_PORTRAIT_STATUS).trailingEdge).toBe(525);
  });

  it('keeps the inset-based row without a status corner', () => {
    expect(drawerTopRow(62, null)).toEqual({
      topPadding: getDrawerTopPadding(62),
      headerHeight: getDrawerTopPadding(62) + DRAWER_SEARCH_BAR_HEIGHT,
      trailingEdge: null,
    });
  });
});
