import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { usesNativeHeader } from '../constants/native-header';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SharedValue } from 'react-native-reanimated';
import type { HeaderBarButtonItem } from 'react-native-screens';
import { useChatStore } from '../store/chatStore';
import NewChatHeaderButton from '../components/NewChatHeaderButton';
import ChatTitle from '../components/chat-screen/ChatTitle';
import OnDevicePill from '../components/chat-screen/OnDevicePill';
import HeaderTitleSlot from '../components/chat-screen/HeaderTitleSlot';
import ContentCentredTitle from '../components/chat-screen/ContentCentredTitle';
import { contentCentreX } from '../components/safe-area/insets';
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
import { useStatusCorner } from './useStatusCorner';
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
  const statusCorner = useStatusCorner();
  const titleMaxWidth = headerTitleMaxWidth(
    width,
    insets,
    actionsInRail ? HEADER_EDGE_PX : HEADER_BUTTON_RESERVE,
    statusCorner ? width - statusCorner.x : 0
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
    if (usesNativeHeader()) return;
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
  const betweenAsymmetricButtons = statusCorner !== null;
  const contentCentre = contentCentreX(width, insets);
  const nativeTitle = useMemo(() => {
    if (hideTitle)
      return (
        <ContentCentredTitle centreX={contentCentre}>
          {title}
        </ContentCentredTitle>
      );
    if (betweenAsymmetricButtons)
      return <HeaderTitleSlot width={titleMaxWidth}>{title}</HeaderTitleSlot>;
    return title;
  }, [
    betweenAsymmetricButtons,
    contentCentre,
    hideTitle,
    title,
    titleMaxWidth,
  ]);
  const nativeHeader = useMemo<NativeChatHeader | null>(
    () => (usesNativeHeader() ? { title: nativeTitle, ...barItems } : null),
    [barItems, nativeTitle]
  );

  return {
    MenuElements,
    titleBottom: hideTitle ? undefined : titleBottom,
    nativeHeader,
  };
}
