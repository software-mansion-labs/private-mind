import { useSettingsStore } from '../../store/settingsStore';
import {
  hasReadAloudRam,
  isReadAloudAllowed,
} from '../../utils/read-aloud/readAloudSupport';
import { useEffectiveReadAloud } from './useEffectiveReadAloud';

export const useReadAloudSupported = (): boolean => {
  const useAnyway = useSettingsStore((state) => state.readAloudUseAnyway);
  const { verdict } = useEffectiveReadAloud();
  return isReadAloudAllowed(hasReadAloudRam(), verdict, useAnyway);
};
