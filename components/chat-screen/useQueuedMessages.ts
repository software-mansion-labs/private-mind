import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import Toast from 'react-native-toast-message';
import type { Attachment } from '../../hooks/useAttachment';
import { useStableCallback } from '../../hooks/useStableCallback';
import { useLLMStore } from '../../store/llmStore';
import { useMessageQueueStore } from '../../store/messageQueueStore';
import { turnEndedWithAnAnswer } from '../../utils/turnEnd';
import { sendWasRefused, type SendRefusal } from './send/sendRefusal';

const NEXT_TURN_STARTS_AFTER_MS = 250;

type Send = (
  userInput: string,
  imagePath?: string,
  attachments?: Attachment[]
) => Promise<boolean | SendRefusal>;

const anotherTurnGotInFirst = (outcome: boolean | SendRefusal) =>
  outcome === false || outcome === 'busy';

export const useQueuedMessages = (chatId: number | null, send: Send) => {
  const respondingHere = useLLMStore(
    (state) =>
      (state.isGenerating || state.isProcessingPrompt) &&
      state.generatingForChatId === chatId
  );

  const sendNext = useStableCallback(() => {
    if (chatId === null) return;
    const queue = useMessageQueueStore.getState();
    const next = queue.handOverNext(chatId);
    if (!next) return;
    const image = next.attachments.find(
      (attachment) => attachment.type === 'image'
    );
    send(next.text, image?.uri, next.attachments)
      .then((outcome) => {
        if (!sendWasRefused(outcome)) return;
        queue.settleHandOver(chatId, false);
        if (anotherTurnGotInFirst(outcome)) return;
        Toast.show({
          type: 'defaultToast',
          text1: 'Could not send the queued message. Tap Send next to retry.',
        });
      })
      .catch((error) => {
        console.error('Failed to send a queued message', error);
        queue.settleHandOver(chatId, false);
      });
  });

  useEffect(() => {
    if (chatId === null || !respondingHere) return;
    useMessageQueueStore.getState().settleHandOver(chatId, true);
  }, [chatId, respondingHere]);

  const wasResponding = useRef(respondingHere);
  useEffect(() => {
    const turnJustEnded = wasResponding.current && !respondingHere;
    wasResponding.current = respondingHere;
    if (!turnJustEnded || chatId === null) return;
    const timer = setTimeout(() => {
      if (AppState.currentState !== 'active') return;
      if (!turnEndedWithAnAnswer(useLLMStore.getState(), chatId)) return;
      sendNext();
    }, NEXT_TURN_STARTS_AFTER_MS);
    return () => clearTimeout(timer);
  }, [chatId, respondingHere, sendNext]);

  return useCallback(() => sendNext(), [sendNext]);
};
