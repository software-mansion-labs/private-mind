import {
  MODAL_CARD_MARGIN,
  MODAL_CARD_MAX_HEIGHT,
  modalCardHeight,
  modalFloatsAsCard,
} from '../constants/modal-card';

const TABLET_LANDSCAPE = { width: 1280, height: 800 };
const TABLET_PORTRAIT = { width: 800, height: 1280 };
const PHONE = { width: 412, height: 915 };
const PHONE_LANDSCAPE = { width: 915, height: 412 };

describe('modalFloatsAsCard', () => {
  it('floats modals over the chat on a tablet in either orientation', () => {
    expect(modalFloatsAsCard(TABLET_LANDSCAPE, false)).toBe(true);
    expect(modalFloatsAsCard(TABLET_PORTRAIT, false)).toBe(true);
  });

  it('keeps modals full screen on a phone, also when it lies on its side', () => {
    expect(modalFloatsAsCard(PHONE, false)).toBe(false);
    expect(modalFloatsAsCard(PHONE_LANDSCAPE, false)).toBe(false);
  });

  it('leaves the modal alone where the system already floats it', () => {
    expect(modalFloatsAsCard(TABLET_LANDSCAPE, true)).toBe(false);
  });
});

describe('modalCardHeight', () => {
  it('keeps a margin above and below the card in a short window', () => {
    expect(modalCardHeight(TABLET_LANDSCAPE)).toBe(800 - MODAL_CARD_MARGIN * 2);
  });

  it('stops growing in a tall window', () => {
    expect(modalCardHeight(TABLET_PORTRAIT)).toBe(MODAL_CARD_MAX_HEIGHT);
  });
});
