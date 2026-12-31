import { getDefaultHeaderHeight } from 'expo-router/react-navigation';

export const REGULAR_HEIGHT_MIN = 500;

const PORTRAIT_LAYOUT = { width: 0, height: 1 };

interface Size {
  width: number;
  height: number;
}

const isCompactHeight = (window: Size) => window.height < REGULAR_HEIGHT_MIN;

export const screenHeaderHeight = (
  window: Size,
  sheet: boolean,
  topInset: number
) =>
  getDefaultHeaderHeight(
    isCompactHeight(window) ? window : PORTRAIT_LAYOUT,
    sheet,
    topInset
  );
