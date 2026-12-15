import { useMemo } from 'react';
import type { HeaderBarButtonItem } from 'react-native-screens';
import { useTheme } from '../context/ThemeContext';
import { withAlpha } from '../styles/colors';
import { HEADER_DIMMED_OPACITY } from '../constants/header-actions';
import { useHeaderActionsBusy, useNewChatAction } from './useHeaderActions';
import { useOpenDrawerAction } from './useOpenDrawerAction';

const MENU_ICON = require('../assets/icons/header/menu.png');
const NEW_CHAT_ICON = require('../assets/icons/header/new-chat.png');

interface HeaderBarItemsOptions {
  showNewChat: boolean;
  newChatIsNoOp: boolean;
}

export function useHeaderBarItems({
  showNewChat,
  newChatIsNoOp,
}: HeaderBarItemsOptions) {
  const { theme } = useTheme();
  const openDrawer = useOpenDrawerAction();
  const startNewChat = useNewChatAction(newChatIsNoOp);
  const busy = useHeaderActionsBusy();
  const itemTint = busy
    ? withAlpha(theme.text.primary, HEADER_DIMMED_OPACITY)
    : theme.text.primary;

  return useMemo(() => {
    const leftItems: HeaderBarButtonItem[] = [
      {
        type: 'button',
        title: 'Chats',
        icon: { type: 'templateSource', templateSource: MENU_ICON },
        onPress: openDrawer,
        tintColor: itemTint,
        accessibilityLabel: 'Chats',
        identifier: 'drawer-toggle',
      },
    ];
    const rightItems: HeaderBarButtonItem[] = showNewChat
      ? [
          {
            type: 'button',
            title: 'New chat',
            icon: { type: 'templateSource', templateSource: NEW_CHAT_ICON },
            onPress: startNewChat,
            tintColor: itemTint,
            accessibilityLabel: 'New chat',
            identifier: 'new-chat-header-button',
          },
        ]
      : [];
    return { leftItems, rightItems, tintColor: theme.text.primary };
  }, [itemTint, openDrawer, showNewChat, startNewChat, theme.text.primary]);
}
