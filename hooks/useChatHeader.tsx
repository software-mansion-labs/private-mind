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
import MeasuredHeaderTitle from '../components/chat-screen/MeasuredHeaderTitle';
import { contentCentreX } from '../components/safe-area/insets';
import DrawerToggleButton from '../components/drawer/DrawerToggleButton';
import { useNavigation } from 'expo-router';
import { useChatMenu } from '../components/chat-menu/useChatMenu';
import { chatLabel } from '../utils/chatLabel';
import {
  cornerReserve,
  HEADER_BUTTON_RESERVE,
  headerTitleMaxWidth,
} from '../constants/chat-screen';
import { HEADER_EDGE_PX } from '../constants/header-actions';
import { useVerticalBarSide } from './useVerticalBarSide';
import { useStatusCorner } from './useStatusCorner';
import {
  useFoldInset,
  useScreenWidth,
} from '../components/drawer/SidebarContext';
import { useHeaderBarItems } from './useHeaderBarItems';
import { useHeadingFollowsTitle } from './useHeadingFollowsTitle';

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
  const { width: windowWidth } = useWindowDimensions();
  const { width, offsetX } = useScreenWidth();
  const insets = useSafeAreaInsets();
  const actionsInRail = useVerticalBarSide() !== null;
  const statusCorner = useStatusCorner();
  const titleMaxWidth = headerTitleMaxWidth(
    width,
    insets,
    actionsInRail ? HEADER_EDGE_PX : HEADER_BUTTON_RESERVE,
    cornerReserve(statusCorner, windowWidth)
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
        { x: offsetX, y: titleBottom ?? 0, width, height: 0, align: 'center' }
      ),
    [openMenu, chatId, chatTitle, titleBottom, width, offsetX]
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
  const contentCentre = offsetX + contentCentreX(width, insets);
  const foldInset = useFoldInset();
  const { headingOffset: offsetToPill, onTitleCentreSettled } =
    useHeadingFollowsTitle({
      contentCentre,
      paneCentre: contentCentre - foldInset / 2,
      layout: `${windowWidth}:${offsetX}:${insets.left}:${insets.right}`,
    });
  const nativeTitle = useMemo(
    () =>
      hideTitle ? (
        <MeasuredHeaderTitle onCentreMeasured={onTitleCentreSettled}>
          {title}
        </MeasuredHeaderTitle>
      ) : (
        title
      ),
    [hideTitle, onTitleCentreSettled, title]
  );
  const headingOffset = usesNativeHeader() && hideTitle ? offsetToPill : 0;
  const nativeHeader = useMemo<NativeChatHeader | null>(
    () => (usesNativeHeader() ? { title: nativeTitle, ...barItems } : null),
    [barItems, nativeTitle]
  );

  return {
    MenuElements,
    titleBottom: hideTitle ? undefined : titleBottom,
    nativeHeader,
    headingOffset,
  };
}
