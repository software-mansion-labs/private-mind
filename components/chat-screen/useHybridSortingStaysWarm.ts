import { useEffect } from 'react';
import type { Model } from '../../database/modelRepository';
import { keepUtilityPrefixWarm, useLLMStore } from '../../store/llmStore';
import { useModelStore } from '../../store/modelStore';
import { useSettingsStore } from '../../store/settingsStore';
import { hybridSortingPrefix } from '../../utils/hybridRouter';
import { biggerModelOfferedTo } from './biggerModelOfferedTo';

export const useHybridSortingStaysWarm = (model: Model | null | undefined) => {
  const sendsHardQuestions = useSettingsStore(
    (state) => state.sendsHardQuestionsToBiggerModel
  );
  const chosenBiggerModelId = useSettingsStore(
    (state) => state.chosenBiggerModelId
  );
  const models = useModelStore((state) => state.models);
  const loadedModelId = useLLMStore((state) => state.model?.id);
  const isLoading = useLLMStore((state) => state.isLoading);

  useEffect(() => {
    const sortsQuestions = !isLoading && !!biggerModelOfferedTo(model);
    keepUtilityPrefixWarm(sortsQuestions ? hybridSortingPrefix : null);
  }, [
    model,
    sendsHardQuestions,
    chosenBiggerModelId,
    models,
    loadedModelId,
    isLoading,
  ]);
};
