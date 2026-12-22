import type { Model } from '../../database/modelRepository';
import { useModelStore } from '../../store/modelStore';
import { useSettingsStore } from '../../store/settingsStore';
import { biggerModelAmong, isHostedModel } from '../../utils/hostedModel';

export const biggerModelOfferedTo = (
  pinnedModel: Model | null | undefined
): Model | null =>
  useSettingsStore.getState().sendsHardQuestionsToBiggerModel &&
  pinnedModel &&
  !isHostedModel(pinnedModel)
    ? biggerModelAmong(
        useModelStore.getState().models,
        useSettingsStore.getState().chosenBiggerModelId
      )
    : null;
