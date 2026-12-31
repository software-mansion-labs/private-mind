import { useCallback } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { useTurnInFlight } from './useTurnInFlight';
import { useSteadyFlag } from './useSteadyFlag';
import { showTurnInFlightNotice } from '../utils/turnInFlightNotice';
import { TURN_IN_FLIGHT_HOLD_MS } from '../constants/header-actions';
import { Feedback } from '../utils/Feedback';
import { useModelUpdateSheetStore } from '../store/modelUpdateSheetStore';
import { useChatStore } from '../store/chatStore';
import { startPhantomChat } from '../utils/startPhantomChat';

export function useHeaderActionsBusy() {
  const turnInFlight = useTurnInFlight();
  return useSteadyFlag(turnInFlight, TURN_IN_FLIGHT_HOLD_MS);
}

export function useNewChatAction(noOp: boolean) {
  const db = useSQLiteContext();
  const turnInFlight = useTurnInFlight();
  return useCallback(() => {
    if (turnInFlight) {
      showTurnInFlightNotice();
      return;
    }
    Feedback.newChat();
    useModelUpdateSheetStore.getState().enterNewChat();
    if (noOp) {
      useChatStore.getState().startBlankChat();
      return;
    }
    startPhantomChat(db, 'replace');
  }, [db, noOp, turnInFlight]);
}
