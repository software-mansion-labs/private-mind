import { useShallow } from 'zustand/react/shallow';
import { useLLMStore } from '../store/llmStore';
import { useModelStore } from '../store/modelStore';
import { isHostedModel } from '../utils/hostedModel';
import { useHostedPlace } from './useHostedPlace';

export const useAnswersLeftPhone = (): boolean => {
  const answersElsewhereNow = useHostedPlace() !== null;
  const hostedModelNames = useModelStore(
    useShallow((state) =>
      state.models.filter(isHostedModel).map((model) => model.modelName)
    )
  );
  const someAnswerCameFromElsewhere = useLLMStore((state) =>
    state.activeChatMessages.some(
      (message) =>
        message.role === 'assistant' &&
        !!message.modelName &&
        hostedModelNames.includes(message.modelName)
    )
  );
  return answersElsewhereNow || someAnswerCameFromElsewhere;
};
