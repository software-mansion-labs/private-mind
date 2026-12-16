import { useLLMStore } from '../store/llmStore';
import { TURN_IN_FLIGHT_HOLD_MS } from '../constants/header-actions';
import { useSteadyFlag } from './useSteadyFlag';

export const useTurnInFlight = (): boolean =>
  useLLMStore(
    (state) =>
      (state.isGenerating || state.isProcessingPrompt) &&
      state.generatingForChatId !== null &&
      state.generatingForChatId === state.activeChatId
  );

export const useTurnLooksInFlight = (): boolean =>
  useSteadyFlag(useTurnInFlight(), TURN_IN_FLIGHT_HOLD_MS);
