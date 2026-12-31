import {
  railOfSplitPaneAwayFromStatusRail,
  verticalBarSide,
} from '../hooks/useVerticalBarSide';

const FOLDED_WIDTH = 466;
const FOLDED_STATUS_RAIL = { x: 382, y: 0, width: 84, height: 174 };
const FOLDED_CAMERA = { x: 399.7, y: 29.3, width: 37, height: 37 };
const OPEN_PORTRAIT_STATUS = { x: 525, y: 0, width: 144, height: 82 };
const LANDSCAPE_DYNAMIC_ISLAND = { x: 11, y: 138, width: 37, height: 126 };

describe('verticalBarSide', () => {
  it('finds the rail on the right of the folded iPhone Duo', () => {
    expect(
      verticalBarSide([FOLDED_CAMERA, FOLDED_STATUS_RAIL], FOLDED_WIDTH, {
        left: 0,
        right: 84,
      })
    ).toBe('right');
  });

  it('finds it on the left, as in the left Split View window', () => {
    expect(
      verticalBarSide([{ x: 0, y: 0, width: 84, height: 174 }], 466, {
        left: 84,
        right: 0,
      })
    ).toBe('left');
  });

  it('reports no rail in open portrait, where the status bar is a wide corner', () => {
    expect(
      verticalBarSide([OPEN_PORTRAIT_STATUS], 669, { left: 0, right: 0 })
    ).toBeNull();
  });

  it('reports no rail for a Dynamic Island beside a landscape iPhone', () => {
    expect(
      verticalBarSide([LANDSCAPE_DYNAMIC_ISLAND], 874, { left: 62, right: 62 })
    ).toBeNull();
  });

  it('reports no rail when the region has no matching inset', () => {
    expect(
      verticalBarSide([FOLDED_STATUS_RAIL], FOLDED_WIDTH, {
        left: 0,
        right: 0,
      })
    ).toBeNull();
  });

  it('finds the rail beside the camera on the cover turned to landscape, where the status block is square', () => {
    expect(
      verticalBarSide(
        [
          { x: 29.3, y: 29.3, width: 37, height: 37 },
          { x: 0, y: 0, width: 84, height: 82 },
        ],
        678,
        { left: 84, right: 0 }
      )
    ).toBe('left');
  });

  it('finds the rail when the cover is turned the other way and the camera block sits at the bottom', () => {
    expect(
      verticalBarSide(
        [
          { x: 611.7, y: 399.7, width: 37, height: 37 },
          { x: 594, y: 384, width: 84, height: 82 },
        ],
        678,
        { left: 0, right: 84 }
      )
    ).toBe('right');
  });
});

describe('railOfSplitPaneAwayFromStatusRail', () => {
  const DUO_SCREEN_WIDTH = 951;
  const DUO_SPLIT_PANE_WIDTH = 469;

  it('puts the rail on the left of a Duo split pane that gets no status rail of its own', () => {
    expect(
      railOfSplitPaneAwayFromStatusRail(
        DUO_SPLIT_PANE_WIDTH,
        DUO_SCREEN_WIDTH,
        false
      )
    ).toBe('left');
  });

  it('finds no rail when the app fills the screen', () => {
    expect(
      railOfSplitPaneAwayFromStatusRail(
        DUO_SCREEN_WIDTH,
        DUO_SCREEN_WIDTH,
        false
      )
    ).toBeNull();
  });

  it('finds no rail in iPad Split View, which keeps a top bar', () => {
    expect(railOfSplitPaneAwayFromStatusRail(507, 1032, true)).toBeNull();
  });
});
