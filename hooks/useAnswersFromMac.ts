import { useAnsweringModelStore } from '../store/answeringModelStore';
import { isHostedModel } from '../utils/hostedModel';

export const useAnswersFromMac = (): boolean =>
  useAnsweringModelStore((state) => isHostedModel(state.model));
