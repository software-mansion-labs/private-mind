import {
  cornerReserve,
  HEADER_TITLE_GAP_PX,
  headerTitleMaxWidth,
} from '../constants/chat-screen';
import { GLASS_BUTTON_SIZE, HEADER_EDGE_PX } from '../constants/header-actions';

const S20_FE_WIDTH = 360;
const IPHONE_17_PRO_WIDTH = 402;
const NO_INSET = { left: 0, right: 0 };

describe('headerTitleMaxWidth', () => {
  it('leaves the same gap beside the glass buttons on both platforms', () => {
    for (const width of [S20_FE_WIDTH, IPHONE_17_PRO_WIDTH]) {
      const gap =
        (width - headerTitleMaxWidth(width, NO_INSET)) / 2 -
        HEADER_EDGE_PX -
        GLASS_BUTTON_SIZE;

      expect(gap).toBe(HEADER_TITLE_GAP_PX);
    }
  });

  it('beats the 80px back-button slot React Navigation reserves on iOS', () => {
    const reservedForAbsentBackButton = IPHONE_17_PRO_WIDTH - (80 + 16) * 2;

    expect(headerTitleMaxWidth(IPHONE_17_PRO_WIDTH, NO_INSET)).toBeGreaterThan(
      reservedForAbsentBackButton
    );
  });

  it('keeps the title clear of a landscape notch inset', () => {
    expect(
      headerTitleMaxWidth(IPHONE_17_PRO_WIDTH, { left: 59, right: 0 })
    ).toBe(headerTitleMaxWidth(IPHONE_17_PRO_WIDTH, NO_INSET) - 59);
  });

  it('gives up only the rail width once, since the header centres the title between its insets', () => {
    const IPHONE_DUO_COVER_WIDTH = 466;
    const RAIL = 84;
    expect(
      headerTitleMaxWidth(IPHONE_DUO_COVER_WIDTH, { left: 0, right: RAIL })
    ).toBe(headerTitleMaxWidth(IPHONE_DUO_COVER_WIDTH - RAIL, NO_INSET));
  });

  it('ends the title before the trailing button the open iPhone Duo pushes left of its status corner', () => {
    const OPEN_PORTRAIT_WIDTH = 669;
    const STATUS_CORNER_WIDTH = 144;
    const titleLeft = HEADER_EDGE_PX + GLASS_BUTTON_SIZE + HEADER_TITLE_GAP_PX;
    const newChatLeft =
      OPEN_PORTRAIT_WIDTH - STATUS_CORNER_WIDTH - GLASS_BUTTON_SIZE;
    const titleRight =
      titleLeft +
      headerTitleMaxWidth(
        OPEN_PORTRAIT_WIDTH,
        NO_INSET,
        undefined,
        STATUS_CORNER_WIDTH
      );
    expect(titleRight).toBeLessThanOrEqual(newChatLeft - HEADER_TITLE_GAP_PX);
  });

  it('reserves the status corner on whichever side it sits', () => {
    expect(cornerReserve({ x: 525, width: 144 }, 669)).toBe(144);
    expect(cornerReserve({ x: 0, width: 144 }, 669)).toBe(144);
    expect(cornerReserve(null, 669)).toBe(0);
  });
});
