import React, { useCallback, useLayoutEffect, useRef } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import ChatBackdrop from '../../../components/chat-screen/ChatBackdrop';
import ChatScreen from '../../../components/chat-screen/ChatScreen';
import { useState } from 'react';
import { useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { useLLMStore } from '../../../store/llmStore';
import { useModelStore } from '../../../store/modelStore';
import { Model } from '../../../database/modelRepository';
import { Message } from '../../../database/chatRepository';
import { UNSET_CHAT_MODEL, useChatStore } from '../../../store/chatStore';
import useChatHeader, {
  type NativeChatHeader,
} from '../../../hooks/useChatHeader';
import { usesNativeHeader } from '../../../constants/native-header';
import type { HeaderBarButtonItem } from 'react-native-screens';
import { useLeaveWhenNoModelsLeft } from '../../../hooks/useLeaveWhenNoModelsLeft';
import { useChatBackGuard } from '../../../hooks/useChatBackGuard';
import NativeHeaderHost from '../../../components/chat-screen/NativeHeaderHost';
import {
  CHAT_ENTRY_ACTION,
  CHAT_ENTRY_ANIMATION,
  ChatEntryAction,
  ChatEntryAnimation,
} from '../../../constants/chat-route-params';

export default function ChatScreenWrapper() {
  const { id, modelId } = useLocalSearchParams<{
    id: string;
    modelId?: string;
  }>();

  const key = `${id}-${modelId || 'default'}`;
  const [nativeHeader, setNativeHeader] = useState<NativeChatHeader | null>(
    null
  );

  const [startsAsNewChat] = useState(() => {
    const { phantomChat, getChatById } = useChatStore.getState();
    const chatId = parseInt(id, 10);
    return phantomChat?.id === chatId && !getChatById(chatId);
  });

  if (!usesNativeHeader()) {
    return (
      <ChatBackdrop startsBehindNewChat={startsAsNewChat}>
        <ChatScreenInner key={key} />
      </ChatBackdrop>
    );
  }

  return (
    <NativeHeaderHost
      title={nativeHeader?.title ?? null}
      leftItems={nativeHeader?.leftItems ?? NO_ITEMS}
      rightItems={nativeHeader?.rightItems ?? NO_ITEMS}
      tintColor={nativeHeader?.tintColor}
    >
      <ChatBackdrop startsBehindNewChat={startsAsNewChat}>
        <ChatScreenInner key={key} onNativeHeaderChange={setNativeHeader} />
      </ChatBackdrop>
    </NativeHeaderHost>
  );
}

const NO_ITEMS: HeaderBarButtonItem[] = [];

export { default as ErrorBoundary } from '../../../components/ScreenErrorFallback';

interface ChatScreenInnerProps {
  onNativeHeaderChange?: (header: NativeChatHeader | null) => void;
}

function ChatScreenInner({ onNativeHeaderChange }: ChatScreenInnerProps) {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const {
    modelId,
    entryAnimation,
    entryAction,
    draft,
  }: {
    modelId: string;
    entryAnimation?: ChatEntryAnimation;
    entryAction?: ChatEntryAction;
    draft?: string;
  } = useLocalSearchParams();
  const { activeChatMessages, activeChatId } = useLLMStore();
  const { getChatById, setChatModel, loadChats, phantomChat } = useChatStore();
  const chatId = parseInt(rawId, 10);
  const chat = getChatById(chatId);
  const isPhantom = phantomChat?.id === chatId && !chat;
  const shouldPlayBranchEntryAnimation =
    entryAnimation === CHAT_ENTRY_ANIMATION.BranchCreated;
  const phantomModelId =
    isPhantom && phantomChat.modelId !== UNSET_CHAT_MODEL
      ? phantomChat.modelId
      : undefined;
  const resolvedModelId =
    chat?.modelId ?? phantomModelId ?? (modelId ? Number(modelId) : undefined);
  const model = useModelStore((state) =>
    resolvedModelId === undefined
      ? undefined
      : state.models.find((m) => m.id === resolvedModelId)
  );
  // Only show the loading/empty state on the very first mount for this
  // chat. useFocusEffect refires on every refocus (including returning
  // from a bottom sheet), and flipping messageHistory to [] mid-session
  // causes Messages.tsx to reset its reveal animation, briefly blanking
  // the chat. If the store already has this chat active, skip the
  // reset and use the existing data. Phantom chats have no history, so
  // skip loading entirely.
  const [isLoading, setIsLoading] = useState(
    !isPhantom && activeChatId !== chatId
  );

  const storeHoldsThisChat = activeChatId === null || activeChatId === chatId;
  const lastOwnHistory = useRef<Message[]>([]);
  if (storeHoldsThisChat) lastOwnHistory.current = activeChatMessages;
  const historyForThisChat = storeHoldsThisChat
    ? activeChatMessages
    : lastOwnHistory.current;

  const isEmpty = !isLoading && historyForThisChat.length === 0;
  const shouldExitOnBack = isPhantom && isEmpty;

  const heroReveal = useSharedValue(useReducedMotion() ? 1 : 0);
  const { MenuElements, titleBottom, nativeHeader, headingOffset } =
    useChatHeader({
      chatId: chatId,
      isEmpty,
      hideTitle: isPhantom || isEmpty,
      pillReveal: heroReveal,
    });

  useFocusEffect(
    useCallback(() => {
      // Read activeChatId via store to avoid re-firing this effect when the
      // store's activeChatId changes while the screen is focused — otherwise
      // clearing activeChatId (e.g. from startPhantomChat during navigation)
      // would retrigger an unwanted re-fetch on the previously-focused chat.
      const currentActiveId = useLLMStore.getState().activeChatId;
      if (currentActiveId === chatId) return;

      const initChat = async () => {
        if (!isPhantom && lastOwnHistory.current.length === 0) {
          setIsLoading(true);
        }
        await useLLMStore.getState().setActiveChatId(chatId);
        setIsLoading(false);
      };

      initChat();
    }, [chatId, isPhantom])
  );

  useChatBackGuard(shouldExitOnBack);
  useLeaveWhenNoModelsLeft(phantomModelId);

  const handleSetModel = async (newModel: Model) => {
    await setChatModel(chatId, newModel.id);
    loadChats();
  };

  useLayoutEffect(() => {
    onNativeHeaderChange?.(nativeHeader);
  }, [nativeHeader, onNativeHeaderChange]);

  return (
    <>
      <ChatScreen
        chatId={chatId}
        chat={chat}
        messageHistory={isLoading ? [] : historyForThisChat}
        isLoading={isLoading}
        model={model}
        selectModel={handleSetModel}
        revealFromTop={shouldPlayBranchEntryAnimation}
        headerTitleBottom={titleBottom}
        opensModelSheet={entryAction === CHAT_ENTRY_ACTION.PickModel}
        initialDraft={draft}
        heroReveal={heroReveal}
        headingOffset={headingOffset}
      />
      {MenuElements}
    </>
  );
}
