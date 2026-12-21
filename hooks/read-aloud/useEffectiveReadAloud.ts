import { useMemo } from 'react';
import { Platform } from 'react-native';
import { useSettingsStore } from '../../store/settingsStore';
import {
  effectiveReadAloudFor,
  type EffectiveReadAloud,
} from '../../utils/read-aloud/readAloudEffective';

export const useEffectiveReadAloud = (): EffectiveReadAloud => {
  const quality = useSettingsStore((state) => state.readAloudQuality);
  const factors = useSettingsStore((state) => state.readAloudSpeedByConfig);
  const speedClasses = useSettingsStore(
    (state) => state.readAloudSpeedClassByConfig
  );
  return useMemo(
    () =>
      effectiveReadAloudFor({ quality, factors, speedClasses }, Platform.OS),
    [quality, factors, speedClasses]
  );
};
