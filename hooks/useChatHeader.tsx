import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { usesNativeChatHeader } from '../constants/native-header';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SharedValue } from 'react-native-reanimated';
import type { HeaderBarButtonItem } from 'react-native-screens';
import { useChatStore } from '../store/chatStore';
import NewChatHeaderButton from '../components/NewChatHeaderButton';
import ChatTitle from '../components/chat-screen/ChatTitle';
import OnDevicePill from '../components/chat-screen/OnDevicePill';
import DrawerToggleButton from '../components/drawer/DrawerToggleButton';
import { useNavigation } from 'expo-router';
import { useChatMenu } from '../components/chat-menu/useChatMenu';
import { chatLabel } from '../utils/chatLabel';
import {
  HEADER_BUTTON_RESERVE,
  headerTitleMaxWidth,
} from '../constants/chat-screen';
import { HEADER_EDGE_PX } from '../constants/header-actions';
import { useVerticalBarSide } from './useVerticalBarSide';
import { useHeaderBarItems } from './useHeaderBarItems';

interface Props {
  chatId: number;
  isEmpty: boolean;
  hideTitle?: boolean;
  pillReveal?: SharedValue<number>;
}

export interface NativeChatHeader {
  title: React.ReactNode;
  leftItems: HeaderBarButtonItem[];
  rightItems: HeaderBarButtonItem[];
  tintColor: string;
}

export default function useChatHeader({
  chatId,
  isEmpty,
  hideTitle = false,
  pillReveal,
}: Props) {
  const navigation = useNavigation();
  const { getChatById } = useChatStore();
  const chat = getChatById(chatId);
  const chatTitle = chat ? chat.title : ``;
  const [titleBottom, setTitleBottom] = useState<number>();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const actionsInRail = useVerticalBarSide() !== null;
  const titleMaxWidth = headerTitleMaxWidth(
    width,
    insets,
    actionsInRail ? HEADER_EDGE_PX : HEADER_BUTTON_RESERVE
  );

  const { openMenu, openChatId, MenuElements } = useChatMenu({
    showPrivacy: true,
  });
  const isOpen = openChatId === chatId;
  const menuTitle = chatLabel({ id: chatId, title: chatTitle });

  const openTitleMenu = useCallback(
    () =>
      openMenu(
        { id: chatId, title: chatTitle },
        { x: 0, y: titleBottom ?? 0, width, height: 0, align: 'center' }
      ),
    [openMenu, chatId, chatTitle, titleBottom, width]
  );

  const title = useMemo(
    () =>
      hideTitle ? (
        <OnDevicePill reveal={pillReveal} />
      ) : (
        <ChatTitle
          title={chat ? menuTitle : ''}
          open={isOpen}
          onPress={chat ? openTitleMenu : undefined}
          onBottomMeasured={setTitleBottom}
          maxWidth={titleMaxWidth}
        />
      ),
    [
      chat,
      hideTitle,
      isOpen,
      menuTitle,
      openTitleMenu,
      pillReveal,
      titleMaxWidth,
    ]
  );

  useLayoutEffect(() => {
    if (usesNativeChatHeader()) return;
    navigation.setOptions({
      headerTitleContainerStyle: { maxWidth: titleMaxWidth },
      headerLeft: () => <DrawerToggleButton glass />,
      headerRight: () => <NewChatHeaderButton noOp={isEmpty} glass />,
      headerTitle: () => title,
    });
  }, [navigation, isEmpty, title, titleMaxWidth]);

  const barItems = useHeaderBarItems({
    showNewChat: true,
    newChatIsNoOp: isEmpty,
  });
  const nativeHeader = useMemo<NativeChatHeader | null>(
    () => (usesNativeChatHeader() ? { title, ...barItems } : null),
    [barItems, title]
  );

  return {
    MenuElements,
    titleBottom: hideTitle ? undefined : titleBottom,
    nativeHeader,
  };
}
