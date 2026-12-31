import React, {
  RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Text,
  StyleSheet,
  View,
  Platform,
  NativeScrollEvent,
  NativeSyntheticEvent,
  type TextInputInstance,
} from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { FlashList, FlashListRef, ListRenderItem } from '@shopify/flash-list';
import Animated, {
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useChatStore } from '../../store/chatStore';
import { useLLMStore } from '../../store/llmStore';
import { Chat } from '../../database/chatRepository';
import { DrawerChatRow } from './DrawerChatRow';
import { WindowRect } from './DrawerItem';
import { DrawerTopBar } from './DrawerTopBar';
import { DrawerNavSection } from './DrawerNavSection';
import { DrawerEmptyState } from './DrawerEmptyState';
import { DrawerFooterDock } from './DrawerFooterDock';
import { GlassScrollEdge } from '../chat-screen/GlassScrollEdge';
import {
  buildChatSections,
  DrawerListItem,
  flattenChatSections,
  sortChatsByRecency,
} from './chatSections';
import { useChatMenu } from '../chat-menu/useChatMenu';
import {
  DRAWER_HORIZONTAL_PADDING,
  getDrawerFooterHeight,
  SECTION_GAP,
  type DrawerTopRow,
} from '../../constants/drawer-layout';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { scrollIndicatorProps } from '../../constants/scroll-indicator';
import { space } from '../../constants/design-system';
import { useDrawerGeometry } from '../../hooks/useDrawerGeometry';
import { useDrawerTopRow } from '../../hooks/useDrawerTopRow';
import {
  useTurnInFlight,
  useTurnLooksInFlight,
} from '../../hooks/useTurnInFlight';
import { showTurnInFlightNotice } from '../../utils/turnInFlightNotice';
import { useOwnFoldSide } from '../fold/FoldSide';

interface Props {
  searching: boolean;
  search: string;
  now: number;
  navHeight: number;
  onNavMeasured: (height: number) => void;
  onChangeSearch: (value: string) => void;
  onOpenSearch?: () => void;
  onCloseSearch: () => void;
  onSearchBlur?: () => void;
  onMenuActiveChange?: (active: boolean) => void;
  onNavigate?: () => void;
  inputRef?: RefObject<TextInputInstance | null>;
  scrollOffsetRef?: RefObject<number>;
  searchProgress?: SharedValue<number>;
  searchExpansion?: SharedValue<number>;
  footerOpacity?: SharedValue<number>;
  newChatCollapse?: SharedValue<number>;
  onListScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

const wasUsedAgain = (previous?: Chat, current?: Chat) =>
  !!previous &&
  !!current &&
  previous.id === current.id &&
  current.lastUsed > previous.lastUsed;

const DrawerMenu = ({
  searching,
  search,
  now,
  navHeight,
  onNavMeasured,
  onChangeSearch,
  onOpenSearch,
  onCloseSearch,
  onSearchBlur,
  onMenuActiveChange,
  onNavigate,
  inputRef,
  scrollOffsetRef,
  searchProgress,
  searchExpansion,
  footerOpacity,
  newChatCollapse,
  onListScroll,
}: Props) => {
  const topRow = useDrawerTopRow();
  const { styles, theme } = useThemedStyles(createStyles, topRow);
  const { headerHeight } = topRow;
  const footerHeight = getDrawerFooterHeight(theme.insets.bottom);
  const { listWidth } = useDrawerGeometry();
  const { height: keyboardHeight } = useReanimatedKeyboardAnimation();
  const collapsedExpansion = useSharedValue(0);
  const expansion = searchExpansion ?? collapsedExpansion;

  const listAreaStyle = useAnimatedStyle(() => ({
    paddingBottom: expansion.get() > 0 ? -keyboardHeight.get() : 0,
  }));

  const router = useRouter();
  const pathname = usePathname();

  const chats = useChatStore((state) => state.chats);
  const interrupt = useLLMStore((state) => state.interrupt);
  const turnInFlight = useTurnInFlight();
  const switchingLooksLocked = useTurnLooksInFlight();
  const foldSide = useOwnFoldSide();

  const { openMenu, openChatId, MenuElements } = useChatMenu({
    onActiveChange: onMenuActiveChange,
  });

  const query = search.trim().toLowerCase();
  const isFiltering = query.length > 0;

  const sortedChats = useMemo(() => sortChatsByRecency(chats), [chats]);
  const sections = useMemo(
    () => buildChatSections(sortedChats, query, now),
    [sortedChats, query, now]
  );

  const items = useMemo(() => flattenChatSections(sections), [sections]);
  const hasNoResults = isFiltering && sections.length === 0;

  const activeChat = useMemo(
    () => chats.find((chat) => pathname === `/chat/${chat.id}`),
    [chats, pathname]
  );
  const lastSeenActiveChat = useRef(activeChat);

  const scrollRef = useRef<FlashListRef<DrawerListItem>>(null);

  const [initialScrollOffset] = useState(() => scrollOffsetRef?.current ?? 0);
  const initialContentOffset = useMemo(
    () => ({ x: 0, y: initialScrollOffset }),
    [initialScrollOffset]
  );
  const isInitialQuery = useRef(true);
  const didRestoreScroll = useRef(false);

  useEffect(() => {
    if (isInitialQuery.current) {
      isInitialQuery.current = false;
      return;
    }

    scrollRef.current?.scrollToOffset({
      offset: query ? 0 : (scrollOffsetRef?.current ?? 0),
      animated: false,
    });
  }, [query, scrollOffsetRef]);

  useEffect(() => {
    const previous = lastSeenActiveChat.current;
    lastSeenActiveChat.current = activeChat;
    if (!wasUsedAgain(previous, activeChat)) return;
    if (scrollOffsetRef) scrollOffsetRef.current = 0;
    scrollRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [activeChat, scrollOffsetRef]);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    onListScroll?.(event);
    if (!scrollOffsetRef || isFiltering) return;
    scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
  };

  const handleContentSizeChange = () => {
    if (Platform.OS === 'ios' || didRestoreScroll.current) return;
    didRestoreScroll.current = true;
    if (initialScrollOffset) {
      scrollRef.current?.scrollToOffset({
        offset: initialScrollOffset,
        animated: false,
      });
    }
  };

  const openChat = useCallback(
    (chatId: number) => {
      if (turnInFlight) {
        if (chatId !== activeChat?.id) showTurnInFlightNotice(foldSide);
        return;
      }
      interrupt();
      router.replace(`/chat/${chatId}`);
      onNavigate?.();
    },
    [turnInFlight, activeChat?.id, foldSide, interrupt, router, onNavigate]
  );

  const openChatMenu = useCallback(
    (chat: Chat, rect: WindowRect) =>
      openMenu(chat, { ...rect, align: 'start' }),
    [openMenu]
  );

  const renderItem: ListRenderItem<DrawerListItem> = useCallback(
    ({ item }) =>
      item.type === 'header' ? (
        <Text
          style={[styles.sectionTitle, !item.first && styles.laterSectionTitle]}
        >
          {item.title}
        </Text>
      ) : (
        <DrawerChatRow
          chat={item.chat}
          active={item.chat.id === activeChat?.id}
          highlighted={openChatId === item.chat.id}
          locked={switchingLooksLocked && item.chat.id !== activeChat?.id}
          onOpen={openChat}
          onOpenMenu={openChatMenu}
        />
      ),
    [
      styles,
      activeChat?.id,
      openChatId,
      switchingLooksLocked,
      openChat,
      openChatMenu,
    ]
  );

  return (
    <View style={styles.container}>
      <Animated.View
        testID="drawer-list-area"
        style={[styles.listArea, listAreaStyle]}
      >
        <FlashList
          ref={scrollRef}
          testID="drawer-scroll"
          data={items}
          renderItem={renderItem}
          keyExtractor={getItemKey}
          getItemType={getItemType}
          extraData={renderItem}
          maintainVisibleContentPosition={NO_CONTENT_POSITION_TRACKING}
          style={styles.scrollView}
          contentContainerStyle={[
            styles.content,
            {
              paddingBottom:
                footerHeight + space.four + (items.length ? SECTION_GAP : 0),
            },
          ]}
          contentOffset={initialContentOffset}
          onScroll={handleScroll}
          onContentSizeChange={handleContentSizeChange}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps={hasNoResults ? 'always' : 'handled'}
          {...scrollIndicatorProps(headerHeight, searching ? 0 : footerHeight)}
          ListHeaderComponent={
            <DrawerNavSection
              collapsed={isFiltering}
              height={navHeight}
              onMeasured={onNavMeasured}
            />
          }
          ListFooterComponent={
            hasNoResults ? (
              <DrawerEmptyState query={search.trim()} onNavigate={onNavigate} />
            ) : null
          }
        />
      </Animated.View>

      <GlassScrollEdge anchor={headerHeight} surface={theme.bg.drawer} />
      <View style={styles.topBar}>
        <DrawerTopBar
          searching={searching}
          search={search}
          onChangeSearch={onChangeSearch}
          onOpenSearch={onOpenSearch}
          onCloseSearch={onCloseSearch}
          onBlur={onSearchBlur}
          inputRef={inputRef}
          progress={searchProgress}
          expansion={searchExpansion}
          trailingEdge={topRow.trailingEdge}
        />
      </View>

      <DrawerFooterDock
        onNavigate={onNavigate}
        newChatCollapse={newChatCollapse}
        width={listWidth}
        opacity={footerOpacity}
        hidden={searching}
      />

      {MenuElements}
    </View>
  );
};

export default React.memo(DrawerMenu);

const NO_CONTENT_POSITION_TRACKING = { disabled: true };

const getItemKey = (item: DrawerListItem) => item.key;

const getItemType = (item: DrawerListItem) => item.type;

const createStyles = (theme: Theme, topRow: DrawerTopRow) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    topBar: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      paddingTop: topRow.topPadding,
      paddingHorizontal: DRAWER_HORIZONTAL_PADDING,
    },
    listArea: {
      flex: 1,
    },
    scrollView: {
      flex: 1,
    },
    content: {
      paddingTop: topRow.headerHeight + space.three,
      paddingBottom: space.four,
      paddingHorizontal: DRAWER_HORIZONTAL_PADDING,
    },
    sectionTitle: {
      alignSelf: 'flex-start',
      paddingHorizontal: space.three,
      paddingBottom: space.one,
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      letterSpacing: 0.24,
      color: theme.text.defaultTertiary,
      marginBottom: space.half,
    },
    laterSectionTitle: {
      marginTop: SECTION_GAP,
    },
  });
