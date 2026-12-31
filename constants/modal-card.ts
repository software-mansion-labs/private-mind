import { usesNativeHeader } from './native-header';

export const MODAL_CARD_WIDTH = 600;
export const MODAL_CARD_MAX_HEIGHT = 760;
export const MODAL_CARD_MARGIN = 48;

const MIN_WINDOW_WIDTH = MODAL_CARD_WIDTH + MODAL_CARD_MARGIN * 2;
const MIN_WINDOW_HEIGHT = 600;

interface Window {
  width: number;
  height: number;
}

export const modalFloatsAsCard = (
  window: Window,
  systemFloatsModals = usesNativeHeader()
) =>
  !systemFloatsModals &&
  window.width >= MIN_WINDOW_WIDTH &&
  window.height >= MIN_WINDOW_HEIGHT;

export const modalCardHeight = (window: Window) =>
  Math.min(MODAL_CARD_MAX_HEIGHT, window.height - MODAL_CARD_MARGIN * 2);
