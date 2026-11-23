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
  recordedSpeedClass,
  speedVerdictFor,
  type ReadAloudSelectionInput,
  type SpeedClassRecord,
  type SpeedVerdict,
} from './readAloudDelivery';
import { autoPrimaryBackend } from './readAloudEngines';
import { isAlternativeEngineBlocked } from './readAloudAlternativeBlock';

export {
  blockAlternativeEngine,
  resetAlternativeEngineBlock,
} from './readAloudAlternativeBlock';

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
  speedClasses?: Record<string, SpeedClassRecord>;
  failed: ReadAloudBackend[];
}

export const effectiveReadAloudFor = (
  choices: ReadAloudChoices,
  os: string
): EffectiveReadAloud => {
  const input: ReadAloudSelectionInput = {
    os,
    ...choices,
    primary: autoPrimaryBackend(),
    alternativeBlocked: isAlternativeEngineBlocked(),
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
      : speedVerdictFor(
          factor,
          recordedSpeedClass(
            choices.factors,
            choices.speedClasses ?? {},
            configKey
          )
        ),
    isTrial: isUntriedAlternative(input, engine),
  };
};

export const currentReadAloudChoices = (): ReadAloudChoices => {
  const state = useSettingsStore.getState();
  return {
    engine: state.readAloudEngine,
    quality: state.readAloudQuality,
    factors: state.readAloudSpeedByConfig,
    speedClasses: state.readAloudSpeedClassByConfig,
    failed: state.readAloudFailedEngines,
  };
};

export const currentEffectiveReadAloud = (): EffectiveReadAloud =>
  effectiveReadAloudFor(currentReadAloudChoices(), Platform.OS);
