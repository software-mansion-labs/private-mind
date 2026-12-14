import {
  addSideInsets,
  TOP_INSET_FLOOR,
  widthBetweenSideInsets,
  withoutSideInsets,
  withTopInsetFloor,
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
