import {
  addSideInsets,
  contentCentreX,
  headingOffsetToTitle,
  insetsMoved,
  shiftBelowNotices,
  MAX_HEADING_FOLLOW,
  sideOnlyTheScreenInsets,
  TOP_INSET_FLOOR,
  widthBetweenSideInsets,
  withoutSideInsets,
  withTopInsetFloor,
  withWiderSideInsets,
  sideInsetsStillReturning,
} from '../components/safe-area/insets';
import {
  REGULAR_HEIGHT_MIN,
  screenHeaderHeight,
} from '../constants/screen-header';

const DUO_RAIL_INSETS = { top: 0, right: 84, bottom: 34, left: 0 };

describe('withTopInsetFloor', () => {
  it('gives headers a top gap when the status bar moved into a side rail', () => {
    expect(withTopInsetFloor(DUO_RAIL_INSETS).top).toBe(TOP_INSET_FLOOR);
  });

  it('leaves a notched iPhone untouched', () => {
    const notched = { top: 62, right: 0, bottom: 34, left: 0 };
    expect(withTopInsetFloor(notched)).toBe(notched);
  });

  it('keeps the side and bottom insets', () => {
    expect(withTopInsetFloor(DUO_RAIL_INSETS)).toMatchObject({
      right: 84,
      bottom: 34,
      left: 0,
    });
  });
});

describe('side inset bookkeeping', () => {
  it('hands descendants no side insets once a region has padded them', () => {
    expect(withoutSideInsets(DUO_RAIL_INSETS)).toEqual({
      ...DUO_RAIL_INSETS,
      right: 0,
    });
  });

  it('counts insets used by nested regions together', () => {
    expect(
      addSideInsets({ left: 0, right: 84 }, { left: 10, right: 0 })
    ).toEqual({ left: 10, right: 84 });
  });

  it('measures the width left between every side inset', () => {
    expect(
      widthBetweenSideInsets(466, { left: 0, right: 84 }, { left: 0, right: 0 })
    ).toBe(382);
  });
});

describe('screenHeaderHeight', () => {
  const PORTRAIT = { width: 466, height: 678 };
  const DUO_OPEN = { width: 951, height: 669 };
  const PHONE_LANDSCAPE = { width: 874, height: 402 };

  it('keeps the full header on the open iPhone Duo even though it is wider than tall', () => {
    expect(screenHeaderHeight(DUO_OPEN, false, 20)).toBe(
      screenHeaderHeight(PORTRAIT, false, 20)
    );
  });

  it('still compacts the header for a phone in landscape', () => {
    expect(PHONE_LANDSCAPE.height).toBeLessThan(REGULAR_HEIGHT_MIN);
    expect(screenHeaderHeight(PHONE_LANDSCAPE, false, 0)).toBeLessThan(
      screenHeaderHeight(PORTRAIT, false, 0)
    );
  });
});

const LEFT_SPLIT_WINDOW = { top: 20, right: 0, bottom: 34, left: 0 };
const LEFT_SPLIT_SCREEN = { left: 84, right: 0 };

describe('withWiderSideInsets', () => {
  it('takes the rail the native header adds in the left Split View window', () => {
    expect(withWiderSideInsets(LEFT_SPLIT_WINDOW, LEFT_SPLIT_SCREEN)).toEqual({
      top: 20,
      right: 0,
      bottom: 34,
      left: 84,
    });
  });

  it('does not stack the folded rail the window already reports', () => {
    expect(
      withWiderSideInsets(DUO_RAIL_INSETS, { left: 0, right: 84 })
    ).toEqual(DUO_RAIL_INSETS);
  });
});

describe('sideOnlyTheScreenInsets', () => {
  it('names the left rail that only the native header screen reports', () => {
    expect(sideOnlyTheScreenInsets(LEFT_SPLIT_WINDOW, LEFT_SPLIT_SCREEN)).toBe(
      'left'
    );
  });

  it('names nothing when the window reports the rail too', () => {
    expect(
      sideOnlyTheScreenInsets(DUO_RAIL_INSETS, { left: 0, right: 84 })
    ).toBeNull();
  });
});

describe('contentCentreX', () => {
  it('centres between the rail and the far edge in the left Split View window', () => {
    expect(contentCentreX(469, LEFT_SPLIT_SCREEN)).toBe(84 + (469 - 84) / 2);
  });

  it('is the middle of the window when nothing is inset', () => {
    expect(contentCentreX(402, { left: 0, right: 0 })).toBe(201);
  });
});

describe('headingOffsetToTitle', () => {
  it('moves the heading to sit under the pill iOS centred in its own bar', () => {
    expect(headingOffsetToTitle(430, 420)).toBe(10);
  });

  it('leaves the heading centred when the title sits far off, like a long title beside a button', () => {
    expect(headingOffsetToTitle(420 + MAX_HEADING_FOLLOW + 1, 420)).toBe(0);
  });
});

describe('insetsMoved', () => {
  const measured = { top: 82, right: 84, bottom: 34, left: 0 };

  it('takes a re-measurement a fraction of a point off as the same insets', () => {
    expect(insetsMoved(measured, { ...measured, right: 83.99998 })).toBe(false);
  });

  it('sees an inset that really changed', () => {
    expect(insetsMoved(measured, { ...measured, right: 0 })).toBe(true);
  });
});

describe('shiftBelowNotices', () => {
  it('leaves the native header where it is while there are no notices', () => {
    expect(shiftBelowNotices(0, 59)).toBe(0);
  });

  it('starts the native header below the notices on a phone with a status bar', () => {
    expect(shiftBelowNotices(93, 59)).toBe(152);
  });

  it('moves it only as far as the sidebar moves where the device has no top inset', () => {
    expect(shiftBelowNotices(93, 0)).toBe(93);
  });
});

describe('sideInsetsStillReturning', () => {
  const RAIL = { left: 84, right: 0 };

  it('keeps the held rail inset while UIKit animates it back in', () => {
    expect(sideInsetsStillReturning(RAIL, { left: 17.3, right: 0 })).toBe(true);
  });

  it('lets go once the rail inset is back, within measurement noise', () => {
    expect(sideInsetsStillReturning(RAIL, { left: 83.67, right: 0 })).toBe(
      false
    );
  });

  it('lets go at once when there was no rail inset to hold', () => {
    expect(
      sideInsetsStillReturning({ left: 0, right: 0 }, { left: 0, right: 0 })
    ).toBe(false);
  });
});
