import { Platform } from 'react-native';
import { toastSpan, toastTopOffset } from '../components/AppToast';

jest.mock('expo-router', () => ({ useSegments: () => [] }));

describe('toastTopOffset', () => {
  it('clears the navigation header, not just the status bar', () => {
    const safeAreaTop = 59;

    expect(toastTopOffset(safeAreaTop)).toBeGreaterThan(safeAreaTop + 44);
  });

  it('grows with the safe area', () => {
    expect(toastTopOffset(59) - toastTopOffset(20)).toBe(39);
  });

  it('leaves a gap between the header and the toast', () => {
    const headerBottom = Platform.OS === 'ios' ? 20 + 44 : 20 + 56;

    expect(toastTopOffset(20)).toBe(headerBottom + 2);
  });

  it('keeps a phone toast where the inset formula puts it once the measured header is known', () => {
    const iPhoneSafeAreaTop = 62;
    const iPhoneNavBarBottom = 116;

    expect(toastTopOffset(iPhoneSafeAreaTop, iPhoneNavBarBottom)).toBe(
      toastTopOffset(iPhoneSafeAreaTop)
    );
  });

  it('follows the measured header on the Duo, whose bar sits below the floored inset', () => {
    const duoFlooredSafeAreaTop = 20;
    const duoNavBarBottom = 82;
    const duoHeaderItemsBottom = 70;

    expect(toastTopOffset(duoFlooredSafeAreaTop)).toBeLessThan(
      duoHeaderItemsBottom
    );
    expect(
      toastTopOffset(duoFlooredSafeAreaTop, duoNavBarBottom)
    ).toBeGreaterThan(duoHeaderItemsBottom);
  });
});

describe('toastSpan', () => {
  const DUO_RAIL = { left: 0, right: 84 };
  const DUO_FOLD = { x: 455.5, y: 0, width: 40, height: 669 };
  const flat = {
    windowWidth: 951,
    sides: DUO_RAIL,
    divisions: [],
    paneRight: 0,
  };
  const halfOpen = { ...flat, divisions: [DUO_FOLD] };

  it('spans a phone between its insets', () => {
    expect(
      toastSpan({
        windowWidth: 402,
        sides: { left: 0, right: 0 },
        divisions: [],
        side: 'right',
        paneLeft: 0,
        paneRight: 0,
      })
    ).toEqual({ from: 0, to: 402 });
  });

  it('sits over the chat pane beside the sidebar, clear of the rail', () => {
    expect(toastSpan({ ...flat, side: 'right', paneLeft: 320 })).toEqual({
      from: 320,
      to: 951 - 84,
    });
  });

  it('keeps as clear of the right edge as the toggle rail keeps it of the left on a tablet', () => {
    expect(
      toastSpan({
        windowWidth: 1280,
        sides: { left: 0, right: 0 },
        divisions: [],
        side: 'right',
        paneLeft: 76,
        paneRight: 76,
      })
    ).toEqual({ from: 76, to: 1280 - 76 });
  });

  it('spans the window when a modal covers the chat', () => {
    expect(toastSpan({ ...flat, side: 'right', paneLeft: 0 })).toEqual({
      from: 0,
      to: 951 - 84,
    });
  });

  it('lands in the half its trigger was in on the half-open Duo', () => {
    expect(toastSpan({ ...halfOpen, side: 'left', paneLeft: 475.5 })).toEqual({
      from: 0,
      to: DUO_FOLD.x,
    });
    expect(toastSpan({ ...halfOpen, side: 'right', paneLeft: 0 })).toEqual({
      from: DUO_FOLD.x + DUO_FOLD.width,
      to: 951 - 84,
    });
  });

  it('never reaches under a rail on the left', () => {
    expect(
      toastSpan({
        windowWidth: 678,
        sides: { left: 84, right: 0 },
        divisions: [],
        side: 'right',
        paneLeft: 0,
        paneRight: 0,
      }).from
    ).toBe(84);
  });
});
