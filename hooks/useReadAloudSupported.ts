import { Platform } from 'react-native';
import { useSettingsStore } from '../store/settingsStore';
import {
  readAloudConfigKey,
  speedVerdictFor,
} from '../utils/readAloudDelivery';
import { hasReadAloudRam, isReadAloudAllowed } from '../utils/readAloudSupport';

export const useReadAloudSupported = (): boolean => {
  const useAnyway = useSettingsStore((state) => state.readAloudUseAnyway);
  const factor = useSettingsStore(
    (state) =>
      state.readAloudSpeedByConfig[
        readAloudConfigKey(
          Platform.OS,
          state.readAloudEngine,
          state.readAloudQuality
        )
      ]
  );
  return isReadAloudAllowed(
    hasReadAloudRam(),
    speedVerdictFor(factor),
    useAnyway
  );
};
