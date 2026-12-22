import { onboardingLayout } from '../hooks/useOnboardingLayout';
import {
  CARD_INSET,
  WIDE_COLUMN_MAX_WIDTH,
  WIDE_LAYOUT_MIN_WIDTH,
} from '../constants/onboarding';

describe('onboardingLayout', () => {
  it('keeps the phone layout untouched below the wide breakpoint', () => {
    expect(onboardingLayout(390, 844)).toEqual({
      screenWidth: 390,
      screenHeight: 844,
      isWide: false,
      isSplit: false,
      panelWidth: 390,
      columnLeft: CARD_INSET,
      columnRight: CARD_INSET,
    });
  });

  it('switches to the wide layout at the breakpoint', () => {
    expect(onboardingLayout(WIDE_LAYOUT_MIN_WIDTH, 960).isWide).toBe(true);
    expect(onboardingLayout(WIDE_LAYOUT_MIN_WIDTH - 1, 960).isWide).toBe(false);
  });

  it('centres copy and controls in a column no wider than the readable maximum', () => {
    const { columnLeft, columnRight, isSplit } = onboardingLayout(800, 1280);
    expect(isSplit).toBe(false);
    expect(800 - columnLeft - columnRight).toBe(WIDE_COLUMN_MAX_WIDTH);
  });

  it('splits a landscape tablet into art on the left and copy on the right', () => {
    const { isSplit, panelWidth, columnLeft, columnRight } = onboardingLayout(
      1280,
      800
    );
    expect(isSplit).toBe(true);
    expect(panelWidth).toBe(640);
    expect(columnLeft).toBeGreaterThanOrEqual(640);
    expect(1280 - columnLeft - columnRight).toBe(WIDE_COLUMN_MAX_WIDTH);
  });

  it('splits any landscape screen, so a short one still gives the art its full height', () => {
    const layout = onboardingLayout(844, 390);
    expect(layout.isWide).toBe(false);
    expect(layout.isSplit).toBe(true);
    expect(layout.panelWidth).toBe(422);
  });
});

describe('onboardingLayout beside an iPhone Duo rail', () => {
  const RAIL = { left: 0, right: 84 };

  it('splits the open display at the hinge, not at the middle of the space left of the rail', () => {
    const { isSplit, panelWidth } = onboardingLayout(951, 669, RAIL);
    expect(isSplit).toBe(true);
    expect(panelWidth).toBe(951 / 2);
  });

  it('keeps the copy column out of the rail on the open display', () => {
    const { columnRight } = onboardingLayout(951, 669, RAIL);
    expect(columnRight).toBeGreaterThanOrEqual(RAIL.right + CARD_INSET);
  });

  it('insets the folded phone layout by the rail on its side only', () => {
    const layout = onboardingLayout(466, 678, RAIL);
    expect(layout.isWide).toBe(false);
    expect(layout.columnLeft).toBe(CARD_INSET);
    expect(layout.columnRight).toBe(RAIL.right + CARD_INSET);
  });

  it('splits the folded cover turned to landscape, with the copy clear of the camera side', () => {
    const CAMERA_RIGHT = { left: 0, right: 84 };
    const layout = onboardingLayout(678, 466, CAMERA_RIGHT);
    expect(layout.isSplit).toBe(true);
    expect(layout.columnRight).toBeGreaterThanOrEqual(84 + CARD_INSET);
  });
});
