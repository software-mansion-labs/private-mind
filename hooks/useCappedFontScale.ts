import { useWindowDimensions } from 'react-native';
import { CAPPED_TEXT_MAX_SCALE } from '../constants/font-scale';

export const useCappedFontScale = (maxScale: number = CAPPED_TEXT_MAX_SCALE) =>
  Math.min(useWindowDimensions().fontScale, maxScale);
