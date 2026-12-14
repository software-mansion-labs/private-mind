import { useWindowDimensions } from 'react-native';
import {
  CARD_INSET,
  WIDE_COLUMN_MAX_WIDTH,
  WIDE_LAYOUT_MIN_WIDTH,
} from '../constants/onboarding';
import { useWindowSideInsets } from '../components/safe-area/SideSafeArea';
import {
  NO_SIDE_INSETS,
  type SideInsets,
} from '../components/safe-area/insets';

export interface OnboardingLayout {
  screenWidth: number;
  screenHeight: number;
  isWide: boolean;
  isSplit: boolean;
  panelWidth: number;
  columnLeft: number;
  columnRight: number;
}

export function onboardingLayout(
  screenWidth: number,
  screenHeight: number,
  sides: SideInsets = NO_SIDE_INSETS
): OnboardingLayout {
  const contentWidth = screenWidth - sides.left - sides.right;
  const isWide = Math.min(contentWidth, screenHeight) >= WIDE_LAYOUT_MIN_WIDTH;
  const isSplit = isWide && contentWidth > screenHeight;
  const panelWidth = isSplit ? screenWidth / 2 : screenWidth;
  const panelLeadingInset = isSplit ? 0 : sides.left;
  const usablePanelWidth = panelWidth - panelLeadingInset - sides.right;
  const columnInset = isWide
    ? Math.max((usablePanelWidth - WIDE_COLUMN_MAX_WIDTH) / 2, CARD_INSET)
    : CARD_INSET;

  return {
    screenWidth,
    screenHeight,
    isWide,
    isSplit,
    panelWidth,
    columnLeft: screenWidth - panelWidth + panelLeadingInset + columnInset,
    columnRight: sides.right + columnInset,
  };
}

export function useOnboardingLayout(): OnboardingLayout {
  const { width, height } = useWindowDimensions();
  const sides = useWindowSideInsets();
  return onboardingLayout(width, height, sides);
}
