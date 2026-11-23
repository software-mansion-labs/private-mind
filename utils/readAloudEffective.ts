import { Platform } from 'react-native';
import { useSettingsStore } from '../store/settingsStore';
import type {
  ReadAloudBackend,
  ReadAloudEngine,
  ReadAloudQuality,
  ReadAloudQualityChoice,
} from '../constants/read-aloud';
import {
  areBothEnginesUnusable,
  effectiveReadAloudEngine,
  effectiveReadAloudQuality,
  isUntriedAlternative,
  readAloudConfigKey,
  speedVerdictFor,
  type ReadAloudSelectionInput,
  type SpeedVerdict,
} from './readAloudDelivery';
import { libraryDefaultBackend } from './readAloudEngines';

export interface EffectiveReadAloud {
  engine: ReadAloudEngine;
  quality: ReadAloudQuality;
  configKey: string;
  factor: number | undefined;
  verdict: SpeedVerdict;
  isTrial: boolean;
}

export interface ReadAloudChoices {
  engine: ReadAloudEngine;
  quality: ReadAloudQualityChoice;
  factors: Record<string, number>;
  failed: ReadAloudBackend[];
}

let alternativeBlocked = false;

export const blockAlternativeEngine = () => {
  alternativeBlocked = true;
};

export const resetAlternativeEngineBlock = () => {
  alternativeBlocked = false;
};

export const effectiveReadAloudFor = (
  choices: ReadAloudChoices,
  os: string
): EffectiveReadAloud => {
  const input: ReadAloudSelectionInput = {
    os,
    ...choices,
    primary: libraryDefaultBackend(),
    alternativeBlocked,
  };
  const engine = effectiveReadAloudEngine(input);
  const quality = effectiveReadAloudQuality(
    os,
    engine,
    choices.quality,
    choices.factors
  );
  const configKey = readAloudConfigKey(os, engine, quality);
  const factor = choices.factors[configKey];
  return {
    engine,
    quality,
    configKey,
    factor,
    verdict: areBothEnginesUnusable(input)
      ? 'unusable'
      : speedVerdictFor(factor),
    isTrial: isUntriedAlternative(input, engine),
  };
};

export const currentReadAloudChoices = (): ReadAloudChoices => {
  const state = useSettingsStore.getState();
  return {
    engine: state.readAloudEngine,
    quality: state.readAloudQuality,
    factors: state.readAloudSpeedByConfig,
    failed: state.readAloudFailedEngines,
  };
};

export const currentEffectiveReadAloud = (): EffectiveReadAloud =>
  effectiveReadAloudFor(currentReadAloudChoices(), Platform.OS);
