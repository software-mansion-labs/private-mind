import {
  DRAWER_EDGE_INSET,
  DRAWER_MAX_WIDTH,
  getDrawerWidth,
} from '../constants/drawer-layout';

describe('getDrawerWidth', () => {
  it('leaves the edge inset beside the drawer on phones', () => {
    const iPhoneProMaxWidth = 440;

    expect(getDrawerWidth(iPhoneProMaxWidth)).toBe(
      iPhoneProMaxWidth - DRAWER_EDGE_INSET
    );
  });

  it('keeps the drawer from covering a wide window like the open Duo in portrait', () => {
    const openDuoPortraitWidth = 669;

    expect(getDrawerWidth(openDuoPortraitWidth)).toBe(DRAWER_MAX_WIDTH);
  });

  it('keeps the phone drawer beside a status rail, as on the folded Duo', () => {
    const foldedDuoLandscapeContentWidth = 594;

    expect(getDrawerWidth(foldedDuoLandscapeContentWidth, true)).toBe(
      foldedDuoLandscapeContentWidth - DRAWER_EDGE_INSET
    );
  });

  it('never goes negative', () => {
    expect(getDrawerWidth(0)).toBe(0);
  });
});
