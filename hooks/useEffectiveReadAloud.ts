import { useMemo } from 'react';
import { Platform } from 'react-native';
import { useSettingsStore } from '../store/settingsStore';
import {
  effectiveReadAloudFor,
  type EffectiveReadAloud,
} from '../utils/readAloudEffective';

export const useEffectiveReadAloud = (): EffectiveReadAloud => {
  const engine = useSettingsStore((state) => state.readAloudEngine);
  const quality = useSettingsStore((state) => state.readAloudQuality);
  const factors = useSettingsStore((state) => state.readAloudSpeedByConfig);
  const speedClasses = useSettingsStore(
    (state) => state.readAloudSpeedClassByConfig
  );
  const failed = useSettingsStore((state) => state.readAloudFailedEngines);
  return useMemo(
    () =>
      effectiveReadAloudFor(
        { engine, quality, factors, speedClasses, failed },
        Platform.OS
      ),
    [engine, quality, factors, speedClasses, failed]
  );
};
