import type { Model } from '../../database/modelRepository';
import { useModelStore } from '../../store/modelStore';
import { useSettingsStore } from '../../store/settingsStore';
import {
  biggerModelAmong,
  isHostedModel,
  runsOnOwnNetwork,
} from '../../utils/hostedModel';

const answersOnThisPhone = (
  pinnedModel: Model | null | undefined
): pinnedModel is Model => !!pinnedModel && !isHostedModel(pinnedModel);

export const biggerModelOfferedTo = (
  pinnedModel: Model | null | undefined
): Model | null =>
  useSettingsStore.getState().sendsHardQuestionsToBiggerModel &&
  answersOnThisPhone(pinnedModel)
    ? biggerModelAmong(
        useModelStore.getState().models,
        useSettingsStore.getState().chosenBiggerModelId
      )
    : null;

export const documentReaderOfferedTo = (
  pinnedModel: Model | null | undefined
): Model | null =>
  useSettingsStore.getState().sendsDocumentsToOwnComputer &&
  answersOnThisPhone(pinnedModel)
    ? biggerModelAmong(
        useModelStore.getState().models.filter(runsOnOwnNetwork),
        useSettingsStore.getState().chosenBiggerModelId
      )
    : null;
