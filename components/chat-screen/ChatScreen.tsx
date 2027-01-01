import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Keyboard,
  Platform,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import { useIsFocused } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import SideSafeArea, {
  SideInsetsUsed,
  useSideInsetPadding,
} from '../safe-area/SideSafeArea';
import { useKeyboardLift } from './useKeyboardLift';
import { useModelSwitch } from './useModelSwitch';
import { sendWasRefused } from './send/sendRefusal';
import { useSendChatMessage } from './useSendChatMessage';
import { useBiggerModelWarmUp } from './useBiggerModelWarmUp';
import { useHybridSortingStaysWarm } from './useHybridSortingStaysWarm';
import { useDocumentReaderWarmUp } from './useDocumentReaderWarmUp';
import { useChatScreenLayout } from './useChatScreenLayout';
import { useChatScreenActions } from './useChatScreenActions';
import Animated, {
  Easing,
  FadeInUp,
  FadeOutUp,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
  withTiming,
} from 'react-native-reanimated';
import { EMPTY_STATE_CONTENT_EXIT_MS } from './gradientHandoff';
import type { MessagesHandle } from './Messages';
import { useLLMStore } from '../../store/llmStore';
import { useChatStore } from '../../store/chatStore';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Chat, type Message } from '../../database/chatRepository';
import { Model } from '../../database/modelRepository';
import Messages from './Messages';
import ChatBar from './ChatBar';
import NewChatHero from './NewChatHero';
import { useHeadingAnchor } from './useHeadingAnchor';
import NewChatSwarm, {
  SWARM_CLEARANCE_WITH_PROMPTS,
  useNewChatStartedWhileAway,
  useSwarmOncePerNewChat,
} from './NewChatSwarm';
import { TopFade, topFadeHeight } from './TopFade';
import { NewChatBackground } from './NewChatBackground';
import { useBackdropBehindNotices } from './HeaderHost';
import UserMessageActionMenu from './UserMessageActionMenu';
import ModelUpdateBanner from './ModelUpdateBanner';
import ReadAloudPlaybackControl from './ReadAloudPlaybackControl';
import ReadAloudDownloadSheet from '../bottomSheets/ReadAloudDownloadSheet';
import { useAnsweringModelStore } from '../../store/answeringModelStore';
import { needsUpdate, requiresUpdate } from '../../utils/modelUpdate';
import { space } from '../../constants/design-system';
import ModelSelectSheet from '../bottomSheets/ModelSelectSheet';
import { useSQLiteContext } from 'expo-sqlite';
import { useVectorStore } from '../../context/VectorStoreContext';
import { WEB_SEARCH_ENABLED } from '../../constants/web';
import { useLegacyChatNotice } from '../../hooks/useLegacyChatNotice';
import { useStopReadAloudOnLeave } from '../../hooks/read-aloud/useStopReadAloudOnLeave';
import { useAutoReadAloud } from '../../hooks/read-aloud/useAutoReadAloud';
import useChatSettings from '../../hooks/useChatSettings';
import { setLastUsedModelId } from '../../utils/lastUsedModel';
import useChatBranching from '../../hooks/useChatBranching';
import { useStableCallback } from '../../hooks/useStableCallback';
import { useBackToDismiss } from '../../hooks/useBackToDismiss';
import {
  LAYOUT_HEIGHT_CHANGE_THRESHOLD,
  NEW_CHAT_HEADING,
} from '../../constants/chat-screen';
import { retryWithPinnedModel } from './loadModelPinnedToChat';
import { useMemoryStallCard } from './useMemoryStallCard';
import { startPhantomChat } from '../../utils/startPhantomChat';
import { CHAT_ENTRY_ACTION } from '../../constants/chat-route-params';

const ANDROID_HEADER_SLACK_BELOW_BUTTONS = 10;
const READ_ALOUD_GAP_BELOW_HEADER =
  Platform.OS === 'android'
    ? space.four - ANDROID_HEADER_SLACK_BELOW_BUTTONS
    : space.four;

interface Props {
  chatId: number;
  chat: Chat | undefined;
  messageHistory: Message[];
  isLoading?: boolean;
  model: Model | undefined;
  selectModel?: (model: Model) => Promise<void>;
  revealFromTop?: boolean;
  headerTitleBottom?: number;
  opensModelSheet?: boolean;
  heroReveal?: SharedValue<number>;
  headingOffset?: number;
}

const NEW_CHAT_BACKDROP = <NewChatBackground />;

export default function ChatScreen({
  chatId,
  chat,
  messageHistory,
  isLoading = false,
  model,
  selectModel,
  revealFromTop = false,
  headerTitleBottom,
  opensModelSheet = false,
  heroReveal,
  headingOffset = 0,
}: Props) {
  const inputRef = useRef<{
    setInput: (text: string) => void;
  }>(null);
  const messagesRef = useRef<MessagesHandle>(null);
  const modelBottomSheetModalRef = useRef<BottomSheetModal>(null);
  const db = useSQLiteContext();

  const { vectorStore, embeddings } = useVectorStore();
  const isModelLoading = useLLMStore((state) => state.isLoading);
  const isGenerating = useLLMStore((state) => state.isGenerating);
  const turnInFlight = useLLMStore(
    (state) => state.isGenerating || state.isProcessingPrompt
  );
  const loadModel = useLLMStore((state) => state.loadModel);
  const generationError = useLLMStore((state) => state.generationError);
  const retryLastGeneration = useLLMStore((state) => state.retryLastGeneration);
  const retryArmedForChatId = useLLMStore((state) => state.retryArmedForChatId);
  const { setChatModel, phantomChat } = useChatStore();
  const phantomChatOpens = useChatStore((state) => state.phantomChatOpens);
  const isPhantomChat = phantomChat?.id === chatId && !chat;

  const { styles, theme } = useThemedStyles(createStyles);
  const headerHeight = useHeaderHeight();
  const sideInsetPadding = useSideInsetPadding();

  const keyboardLift = useKeyboardLift();
  const chatBarStickyStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: keyboardLift.value }],
  }));

  const { settings: chatSettings, setSetting } = useChatSettings(chatId);

  const enabledSources =
    chat?.enabledSources || phantomChat?.enabledSources || [];

  // Shared values for KeyboardChatScrollView
  const extraContentPadding = useSharedValue(0);
  const [chatBarHeight, setChatBarHeight] = useState(0);
  const messageIds = useMemo(
    () => messageHistory.map((message) => message.id),
    [messageHistory]
  );

  useEffect(() => {
    extraContentPadding.set(0);
  }, [model?.id, extraContentPadding]);

  const isEmpty = !isLoading && messageHistory.length === 0;
  const [leavingEmptyChat, setLeavingEmptyChat] = useState(false);
  useEffect(() => {
    if (!isEmpty) setLeavingEmptyChat(false);
  }, [isEmpty]);
  const showsEmptyState = isEmpty && !leavingEmptyChat;
  const hasMessages = isLoading || messageHistory.length > 0;

  const {
    rootRef,
    rootFrame,
    handleRootLayout,
    userActionMenu,
    setUserActionMenu,
    userActionMenuPosition,
    topFadeStyle,
    showGradient,
    fadeBottom,
    topFadeAnchor,
  } = useChatScreenLayout({
    isEmpty: showsEmptyState,
    headerTitleBottom,
    headerHeight,
  });
  useBackdropBehindNotices(
    showGradient ? NEW_CHAT_BACKDROP : null,
    topFadeStyle
  );
  const chatBarTopClearance = Math.max(
    headerHeight,
    topFadeHeight(topFadeAnchor)
  );
  useBackToDismiss(userActionMenu.isOpen, () =>
    setUserActionMenu({ isOpen: false })
  );

  const { branchMarkers, handleForkMessage, handleBranchMarkerPress } =
    useChatBranching({
      chatId,
      messageHistoryLength: messageHistory.length,
    });
  const [speechInputOpen, setSpeechInputOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const barHeight = useSharedValue(0);
  const handleBarLayout = useCallback(
    (event: LayoutChangeEvent) => {
      barHeight.set(event.nativeEvent.layout.height);
    },
    [barHeight]
  );
  const roomBelowHeader = useDerivedValue(
    () =>
      rootFrame.height - barHeight.get() + keyboardLift.value - headerHeight,
    [rootFrame.height, headerHeight]
  );

  const handleBarGrow = useCallback(() => {
    setTimeout(() => {
      messagesRef.current?.scrollToEndIfAtBottom();
    }, 100);
  }, []);

  // Freeze the scroll view's layout whenever any overlay (model picker,
  // attachment sheet) is presented so keyboard dismiss → sheet open doesn't
  // cause an intermediate content jump.
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const attachmentSheetOpen = useSharedValue(false);
  const handleAttachmentSheetStateChange = useCallback(
    (open: boolean) => attachmentSheetOpen.set(open),
    [attachmentSheetOpen]
  );

  useEffect(() => {
    setModelSheetOpen(false);
    attachmentSheetOpen.set(false);
  }, [model?.id, attachmentSheetOpen]);

  const handlePresentModelSheet = useCallback(() => {
    Keyboard.dismiss();
    setUserActionMenu({ isOpen: false });
    modelBottomSheetModalRef.current?.present();
  }, [setUserActionMenu]);

  const handleChatBarHeightChange = useCallback((height: number) => {
    setChatBarHeight((current) =>
      Math.abs(current - height) > LAYOUT_HEIGHT_CHANGE_THRESHOLD
        ? height
        : current
    );
  }, []);

  const handleSelectModel = async (selectedModel: Model) => {
    try {
      await loadModel(selectedModel);
      if (useLLMStore.getState().model?.id !== selectedModel.id) return false;

      if (chatId && !model) {
        await setChatModel(chatId, selectedModel.id);
      }

      await setLastUsedModelId(selectedModel.id);
      await selectModel?.(selectedModel);
      return true;
    } catch (error) {
      console.error('Error loading model:', error);
      return false;
    }
  };

  const {
    pendingModel,
    isSwitching,
    pickModel,
    handleSheetStateChange: handleModelSwitchSheetState,
    whenSettled: whenModelSwitchSettles,
  } = useModelSwitch(handleSelectModel);

  const answeringModel = pendingModel ?? model;

  const handleModelPicked = useCallback(
    (picked: Model) => {
      if (picked.id !== model?.id) pickModel(picked);
    },
    [model?.id, pickModel]
  );

  const presentedSheetOnEntry = useRef(false);
  useEffect(() => {
    if (!opensModelSheet || presentedSheetOnEntry.current) return;
    presentedSheetOnEntry.current = true;
    handlePresentModelSheet();
  }, [opensModelSheet, handlePresentModelSheet]);

  const handleModelSheetStateChange = useCallback(
    (isOpen: boolean) => {
      setModelSheetOpen(isOpen);
      handleModelSwitchSheetState(isOpen);
    },
    [handleModelSwitchSheetState]
  );

  useBiggerModelWarmUp(model);
  useHybridSortingStaysWarm(model);
  useDocumentReaderWarmUp(model, enabledSources.length > 0);

  const sendChatMessage = useSendChatMessage({
    chatId,
    model,
    messageHistory,
    chatSettings,
    enabledSources,
    vectorStore,
    embeddings,
    messagesRef,
    db,
    isGenerating,
    isModelLoading,
    isSwitching,
    waitForModelSwitch: whenModelSwitchSettles,
  });
  const emptyStateShown = useSharedValue(1);
  useEffect(() => {
    emptyStateShown.set(
      withTiming(showsEmptyState ? 1 : 0, {
        duration: EMPTY_STATE_CONTENT_EXIT_MS,
        easing: Easing.out(Easing.quad),
      })
    );
  }, [showsEmptyState, emptyStateShown]);
  const handleSendMessage = useStableCallback(
    async (...message: Parameters<typeof sendChatMessage>) => {
      const startsTheChat = isEmpty;
      if (startsTheChat) setLeavingEmptyChat(true);
      try {
        const outcome = await sendChatMessage(...message);
        if (startsTheChat && sendWasRefused(outcome)) {
          setLeavingEmptyChat(false);
        }
        return outcome;
      } catch (error) {
        if (startsTheChat) setLeavingEmptyChat(false);
        throw error;
      }
    }
  );

  const {
    handleThinkingToggle,
    thinkingEnabled,
    handleWebSearchToggle,
    handleSelectPrompt,
    webSearchEnabled,
  } = useChatScreenActions({
    chatId,
    chat,
    model,
    chatSettings,
    setSetting,
    db,
    inputRef,
    modelSwitching: isSwitching,
  });

  const chatGenerationError =
    generationError?.chatId === chatId ? generationError.message : undefined;

  const handleRetryGeneration = useCallback(() => {
    messagesRef.current?.onMessageSent({ questionAlreadyShown: true });
    retryWithPinnedModel(
      isSwitching ? undefined : model,
      retryLastGeneration
    ).catch((error) => {
      console.error('Failed to retry generation:', error);
    });
  }, [model, retryLastGeneration, isSwitching]);

  const handleNewChatWithAnotherModel = useCallback(() => {
    startPhantomChat(db, 'push', undefined, CHAT_ENTRY_ACTION.PickModel).catch(
      (error) => {
        console.error('Failed to open a new chat for another model:', error);
      }
    );
  }, [db]);

  const memoryStallCard = useMemoryStallCard({
    chatId,
    model,
    busy: isModelLoading || isSwitching,
    startNewChat: handleNewChatWithAnotherModel,
    retryWithChatModel: handleRetryGeneration,
  });

  const scrollBottomOffset = theme.insets.bottom;
  const updateReplacesInput =
    !isPhantomChat && !!model && requiresUpdate(model);
  const showUpdateBanner =
    hasMessages && !!model && needsUpdate(model) && !updateReplacesInput;
  const [updateBannerHeight, setUpdateBannerHeight] = useState(0);
  const handleUpdateBannerLayout = useCallback(
    (e: { nativeEvent: { layout: { height: number } } }) =>
      setUpdateBannerHeight(e.nativeEvent.layout.height + space.two),
    []
  );
  const messagesTopInset =
    headerHeight + (showUpdateBanner ? updateBannerHeight : 0);

  useLegacyChatNotice(messageHistory);

  const showHero =
    showsEmptyState &&
    !!model?.isDownloaded &&
    !speechInputOpen &&
    rootFrame.height > 0;
  const isFocused = useIsFocused();

  useEffect(() => {
    if (!isFocused) return;
    useAnsweringModelStore.setState({ model: answeringModel ?? null });
  }, [answeringModel, isFocused]);

  useStopReadAloudOnLeave(chatId);
  useAutoReadAloud(chatId, !isFocused || speechInputOpen);
  const givingWayToNewChat =
    useLLMStore((state) => state.activeChatId === null) && !!chat;
  const swarmMayPlay = showHero && isFocused && !givingWayToNewChat;
  const playSwarm = useSwarmOncePerNewChat(swarmMayPlay, phantomChatOpens);
  const heading = useHeadingAnchor(rootRef, rootFrame.height, headingOffset);
  const heroOpacityBeforeSwarm = useReducedMotion() ? 1 : 0;
  const headingReveal = useSharedValue(heroOpacityBeforeSwarm);
  const ownBadgeReveal = useSharedValue(heroOpacityBeforeSwarm);
  const badgeReveal = heroReveal ?? ownBadgeReveal;
  const swarmQueuedForReturn = useNewChatStartedWhileAway(
    swarmMayPlay,
    phantomChatOpens
  );
  useLayoutEffect(() => {
    if (!swarmQueuedForReturn) return;
    headingReveal.set(heroOpacityBeforeSwarm);
    badgeReveal.set(heroOpacityBeforeSwarm);
  }, [
    badgeReveal,
    headingReveal,
    heroOpacityBeforeSwarm,
    swarmQueuedForReturn,
  ]);

  return (
    <View
      ref={rootRef}
      style={styles.container}
      collapsable={false}
      onLayout={handleRootLayout}
    >
      {playSwarm && (
        <NewChatSwarm
          key={phantomChatOpens}
          screenHeight={rootFrame.height}
          headingClearance={SWARM_CLEARANCE_WITH_PROMPTS}
          keyboardLift={keyboardLift}
          heading={NEW_CHAT_HEADING}
          headingAnchor={heading.anchor}
          headingReveal={headingReveal}
          badgeReveal={badgeReveal}
        />
      )}
      <SideSafeArea style={styles.messagesLayer} pointerEvents="box-none">
        <Messages
          ref={messagesRef}
          chatHistory={messageHistory}
          extraContentPadding={extraContentPadding}
          isGenerating={isGenerating}
          turnInFlight={turnInFlight}
          generationError={chatGenerationError}
          onRetryGeneration={handleRetryGeneration}
          canRetryGeneration={retryArmedForChatId === chatId}
          turnFooter={memoryStallCard}
          bottomOffset={scrollBottomOffset}
          barHeight={barHeight}
          freeze={modelSheetOpen}
          frozenWhile={attachmentSheetOpen}
          revealFromTop={revealFromTop}
          branchMarkers={branchMarkers}
          onForkMessage={handleForkMessage}
          onBranchMarkerPress={handleBranchMarkerPress}
          onUserActionMenuChange={setUserActionMenu}
          chatBarInset={chatBarHeight}
          topInset={messagesTopInset}
          fadeBottom={fadeBottom}
        />
      </SideSafeArea>

      {showHero && (
        <NewChatHero
          screenHeight={rootFrame.height}
          headerBottom={headerHeight}
          headingOffset={headingOffset}
          barHeight={barHeight}
          keyboardLift={keyboardLift}
          onWhatsNewOpenChange={setWhatsNewOpen}
          headingRef={heading.textRef}
          onHeadingLayout={heading.onTextLayout}
          headingReveal={headingReveal}
          badgeReveal={badgeReveal}
        />
      )}

      <Animated.View
        onLayout={handleBarLayout}
        style={[
          styles.chatBarSticky,
          sideInsetPadding,
          rootFrame.height > 0 && {
            maxHeight: rootFrame.height - chatBarTopClearance,
          },
          chatBarStickyStyle,
        ]}
      >
        <SideInsetsUsed>
          <ChatBar
            chatId={chatId}
            onSend={handleSendMessage}
            onSelectModel={handlePresentModelSheet}
            modelLocked={!isPhantomChat}
            onSelectPrompt={handleSelectPrompt}
            ref={inputRef}
            model={model}
            pendingModel={pendingModel}
            isVisionModel={answeringModel?.vision === true}
            extraContentPadding={extraContentPadding}
            thinkingEnabled={thinkingEnabled}
            onThinkingToggle={handleThinkingToggle}
            webSearchEnabled={webSearchEnabled}
            onWebSearchToggle={
              WEB_SEARCH_ENABLED ? handleWebSearchToggle : undefined
            }
            hasMessages={hasMessages}
            disabled={isModelLoading && !isSwitching}
            modelSwitching={isSwitching}
            onAttachmentSheetStateChange={handleAttachmentSheetStateChange}
            onHeightChange={handleChatBarHeightChange}
            onBarGrow={handleBarGrow}
            onSpeechInputChange={setSpeechInputOpen}
            promptsPaused={modelSheetOpen || whatsNewOpen || !isPhantomChat}
            promptsShown={emptyStateShown}
            promptsRoom={roomBelowHeader}
          />
        </SideInsetsUsed>
      </Animated.View>

      {showGradient && !showsEmptyState && (
        <Animated.View
          style={[
            styles.topFadeOverlay,
            { height: topFadeHeight(topFadeAnchor) },
            topFadeStyle,
          ]}
          pointerEvents="none"
        >
          <TopFade
            anchor={topFadeAnchor}
            backdrop={<NewChatBackground />}
            backdropHeight={rootFrame.height}
          />
        </Animated.View>
      )}

      {showUpdateBanner && model && (
        <Animated.View
          entering={FadeInUp}
          exiting={FadeOutUp}
          style={[
            styles.updateBannerOverlay,
            sideInsetPadding,
            { top: headerHeight + space.two },
          ]}
          pointerEvents="box-none"
          onLayout={handleUpdateBannerLayout}
          testID="update-banner-overlay"
        >
          <SideInsetsUsed>
            <ModelUpdateBanner model={model} floating />
          </SideInsetsUsed>
        </Animated.View>
      )}

      <ReadAloudPlaybackControl
        messageIds={messageIds}
        offset={messagesTopInset + READ_ALOUD_GAP_BELOW_HEADER}
      />

      {userActionMenuPosition && (
        <View
          style={[styles.userActionMenuOverlay, userActionMenuPosition]}
          pointerEvents="box-none"
        >
          <UserMessageActionMenu onCopy={userActionMenu.onCopy} />
        </View>
      )}

      <ModelSelectSheet
        bottomSheetModalRef={modelBottomSheetModalRef}
        onModelPicked={handleModelPicked}
        onSheetStateChange={handleModelSheetStateChange}
        currentModelId={model?.id}
      />
      <ReadAloudDownloadSheet />
    </View>
  );
}

const createStyles = () =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    messagesLayer: {
      flex: 1,
      zIndex: 1,
      elevation: 1,
      overflow: 'visible',
    },
    updateBannerOverlay: {
      position: 'absolute',
      left: 0,
      right: 0,
      alignItems: 'center',
      zIndex: 4,
      elevation: 4,
    },
    userActionMenuOverlay: {
      position: 'absolute',
      zIndex: 1000,
      elevation: 1000,
    },
    topFadeOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 3,
      elevation: 3,
    },
    chatBarSticky: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      zIndex: 2,
      elevation: 2,
    },
  });
