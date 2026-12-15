import { Platform } from 'react-native';
import { useSettingsStore } from '../../store/settingsStore';
import type {
  ReadAloudQuality,
  ReadAloudQualityChoice,
} from '../../constants/read-aloud';
import {
  effectiveReadAloudQuality,
  readAloudConfigKey,
  recordedSpeedClass,
  speedVerdictFor,
  type SpeedClassRecord,
  type SpeedVerdict,
} from './readAloudDelivery';

export interface EffectiveReadAloud {
  quality: ReadAloudQuality;
  configKey: string;
  factor: number | undefined;
  verdict: SpeedVerdict;
}

export interface ReadAloudChoices {
  quality: ReadAloudQualityChoice;
  factors: Record<string, number>;
  speedClasses?: Record<string, SpeedClassRecord>;
}

export const effectiveReadAloudFor = (
  choices: ReadAloudChoices,
  os: string
): EffectiveReadAloud => {
  const quality = effectiveReadAloudQuality(
    os,
    choices.quality,
    choices.factors
  );
  const configKey = readAloudConfigKey(os, quality);
  const factor = choices.factors[configKey];
  return {
    quality,
    configKey,
    factor,
    verdict: speedVerdictFor(
      factor,
      recordedSpeedClass(choices.factors, choices.speedClasses ?? {}, configKey)
    ),
  };
};

export const currentReadAloudChoices = (): ReadAloudChoices => {
  const state = useSettingsStore.getState();
  return {
    quality: state.readAloudQuality,
    factors: state.readAloudSpeedByConfig,
    speedClasses: state.readAloudSpeedClassByConfig,
  };
};

export const currentEffectiveReadAloud = (): EffectiveReadAloud =>
  effectiveReadAloudFor(currentReadAloudChoices(), Platform.OS);
