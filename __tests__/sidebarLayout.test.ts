import {
  paneOffset,
  widthMirroringRail,
  SIDEBAR_MIN_CONTENT_WIDTH,
  SIDEBAR_RAIL_WIDTH,
  SIDEBAR_WIDTH,
  sidebarLayout,
} from '../constants/sidebar';

const NO_INSETS = { left: 0, right: 0 };
const DUO_RAIL = { left: 0, right: 84 };

describe('sidebarLayout', () => {
  it('shows a sidebar on the open iPhone Duo in landscape, measured beside the rail', () => {
    expect(sidebarLayout(951, DUO_RAIL, [])).toEqual({
      available: true,
      width: SIDEBAR_WIDTH,
      listWidth: SIDEBAR_WIDTH,
      foldInset: 0,
    });
  });

  it('shows it on any window wide enough, such as a tablet, not only on the Duo', () => {
    expect(sidebarLayout(1194, NO_INSETS, []).available).toBe(true);
  });

  it('keeps the slide-over drawer on the open Duo in portrait and on phones', () => {
    expect(sidebarLayout(669, NO_INSETS, []).available).toBe(false);
    expect(sidebarLayout(402, NO_INSETS, []).available).toBe(false);
  });

  it('keeps the drawer when the room beside the rail is too narrow, as in Split View', () => {
    expect(
      sidebarLayout(SIDEBAR_MIN_CONTENT_WIDTH + 40, DUO_RAIL, []).available
    ).toBe(false);
  });

  it('gives the sidebar exactly half of the half-open Duo and keeps its list out of the fold', () => {
    const halfOpenFold = { x: 455.5, y: 0, width: 40, height: 669 };
    expect(sidebarLayout(951, DUO_RAIL, [halfOpenFold])).toEqual({
      available: true,
      width: 951 / 2,
      listWidth: 455.5,
      foldInset: 20,
    });
  });

  it('ignores a horizontal fold, which does not divide the columns', () => {
    const fold = { x: 0, y: 330, width: 951, height: 20 };
    expect(sidebarLayout(951, DUO_RAIL, [fold]).width).toBe(SIDEBAR_WIDTH);
  });
});

describe('paneOffset', () => {
  it('starts the chat pane at the window edge where there is no sidebar', () => {
    expect(paneOffset(sidebarLayout(402, NO_INSETS, []), false, 0)).toBe(0);
  });

  it('starts it after the sidebar while the sidebar shows', () => {
    expect(paneOffset(sidebarLayout(951, DUO_RAIL, []), false, 0)).toBe(
      SIDEBAR_WIDTH
    );
  });

  it('starts it after the toggle rail while the sidebar is hidden', () => {
    expect(paneOffset(sidebarLayout(951, DUO_RAIL, []), true, 0)).toBe(
      SIDEBAR_RAIL_WIDTH
    );
  });

  it('starts it past the fold on the half-open Duo', () => {
    const fold = { x: 455.5, y: 0, width: 40, height: 669 };
    expect(paneOffset(sidebarLayout(951, DUO_RAIL, [fold]), false, 0)).toBe(
      fold.x + fold.width
    );
  });
});

describe('widthMirroringRail', () => {
  it('pads the right of a tablet as much as the toggle rail pads its left', () => {
    expect(
      widthMirroringRail(sidebarLayout(1280, NO_INSETS, []), NO_INSETS)
    ).toBe(SIDEBAR_RAIL_WIDTH);
  });

  it('adds nothing on the Duo, whose status rail already holds the right side', () => {
    expect(widthMirroringRail(sidebarLayout(951, DUO_RAIL, []), DUO_RAIL)).toBe(
      0
    );
  });

  it('only tops up a right inset narrower than the rail', () => {
    const sides = { left: 0, right: 24 };
    expect(widthMirroringRail(sidebarLayout(1280, sides, []), sides)).toBe(
      SIDEBAR_RAIL_WIDTH - 24
    );
  });

  it('adds nothing where there is no sidebar, as on phones', () => {
    expect(
      widthMirroringRail(sidebarLayout(402, NO_INSETS, []), NO_INSETS)
    ).toBe(0);
  });
});
