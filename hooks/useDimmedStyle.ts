import { useEffect } from 'react';
import {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  dimOpacity,
  HEADER_DIM_IN_MS,
  HEADER_DIM_OUT_MS,
} from '../constants/header-actions';

export const useDimmedStyle = (dimmed: boolean) => {
  const progress = useSharedValue(dimmed ? 1 : 0);

  useEffect(() => {
    progress.set(
      withTiming(dimmed ? 1 : 0, {
        duration: dimmed ? HEADER_DIM_IN_MS : HEADER_DIM_OUT_MS,
      })
    );
  }, [dimmed, progress]);

  return useAnimatedStyle(() => ({ opacity: dimOpacity(progress.get()) }));
};
