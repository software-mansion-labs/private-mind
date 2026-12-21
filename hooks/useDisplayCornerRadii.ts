import { useEffect, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import {
  getDisplayCornerRadii,
  STRAIGHT_CORNERS,
  type CornerRadii,
} from '../modules/display-corners';

export const useDisplayCornerRadii = (refreshOn?: unknown): CornerRadii => {
  const [radii, setRadii] = useState(STRAIGHT_CORNERS);
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    let current = true;
    getDisplayCornerRadii().then((next) => {
      if (current) setRadii(next);
    });
    return () => {
      current = false;
    };
  }, [width, height, refreshOn]);

  return radii;
};
