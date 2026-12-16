import { useCallback } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { useTurnInFlight, useTurnLooksInFlight } from './useTurnInFlight';
import { showTurnInFlightNotice } from '../utils/turnInFlightNotice';
import { Feedback } from '../utils/Feedback';
import { useModelUpdateSheetStore } from '../store/modelUpdateSheetStore';
import { useChatStore } from '../store/chatStore';
import { startPhantomChat } from '../utils/startPhantomChat';

export function useHeaderActionsBusy() {
  return useTurnLooksInFlight();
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
