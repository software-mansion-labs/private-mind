import React from 'react';
import {
  act,
  render,
  screen,
  fireEvent,
  within,
} from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('react-native-gesture-handler', () => {
  const RN = require('react-native');
  return { ScrollView: RN.ScrollView, Pressable: RN.Pressable };
});

jest.mock('expo-sqlite', () => ({
  useSQLiteContext: jest.fn(() => ({})),
}));

const mockReplace = jest.fn();
const mockPush = jest.fn();
let mockPathname = '/';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useRouter: () => ({ replace: mockReplace, push: mockPush, back: jest.fn() }),
  usePathname: () => mockPathname,
}));

const mockStartPhantomChat = jest.fn();
jest.mock('../utils/startPhantomChat', () => ({
  startPhantomChat: (...args: unknown[]) => mockStartPhantomChat(...args),
}));

const mockToast = jest.fn();
jest.mock('react-native-toast-message', () => ({
  __esModule: true,
  default: { show: (...args: unknown[]) => mockToast(...args) },
}));

const mockInterrupt = jest.fn();
const mockLlmState = {
  interrupt: mockInterrupt,
  isGenerating: false,
  isProcessingPrompt: false,
  generatingForChatId: null as number | null,
  activeChatId: null as number | null,
};
jest.mock('../store/llmStore', () => ({
  useLLMStore: jest.fn((selector?: (state: unknown) => unknown) =>
    selector ? selector(mockLlmState) : mockLlmState
  ),
}));

const startTurnInChat = (chatId: number) => {
  mockLlmState.isGenerating = true;
  mockLlmState.generatingForChatId = chatId;
  mockLlmState.activeChatId = chatId;
};

const noTurnRunning = () => {
  mockLlmState.isGenerating = false;
  mockLlmState.isProcessingPrompt = false;
  mockLlmState.generatingForChatId = null;
  mockLlmState.activeChatId = null;
};

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const mockNow = new Date('2026-03-10T12:00:00Z').getTime();
const initialChats = [
  { id: 1, modelId: 1, title: 'Pizza recipe', lastUsed: mockNow - HOUR },
  { id: 2, modelId: 1, title: 'Meeting notes', lastUsed: mockNow - 2 * HOUR },
  { id: 3, modelId: 1, title: 'Trip to Rome', lastUsed: mockNow - DAY },
];
let mockChats = initialChats;

const mockRenameChat = jest.fn();
const mockDeleteChat = jest.fn();
let mockPhantomChat: { id: number } | null = null;
jest.mock('../store/chatStore', () => ({
  useChatStore: jest.fn(
    (selector?: (state: Record<string, unknown>) => unknown) => {
      const state = {
        chats: mockChats,
        phantomChat: mockPhantomChat,
        getChatById: (id: number) => mockChats.find((chat) => chat.id === id),
        renameChat: mockRenameChat,
        deleteChat: mockDeleteChat,
      };
      return selector ? selector(state) : state;
    }
  ),
}));

jest.mock('../context/VectorStoreContext', () => ({
  useVectorStore: jest.fn(() => ({ vectorStore: null })),
}));

jest.mock('../database/exportImportRepository', () => ({
  exportChatRoom: jest.fn(),
}));

import DrawerMenu from '../components/drawer/DrawerMenu';
import { OnFoldSide } from '../components/fold/FoldSide';
import { useModelUpdateSheetStore } from '../store/modelUpdateSheetStore';
import { Feedback } from '../utils/Feedback';

const navigateFeedback = jest
  .spyOn(Feedback, 'navigate')
  .mockImplementation(() => {});

const setPlatform = (os: string) => {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
};

const ORIGINAL_OS = Platform.OS;

const defaultProps = {
  searching: false,
  search: '',
  now: mockNow,
  navHeight: 151,
  onNavMeasured: jest.fn(),
  onChangeSearch: jest.fn(),
  onOpenSearch: jest.fn(),
  onCloseSearch: jest.fn(),
};

type MenuProps = React.ComponentProps<typeof DrawerMenu>;

const renderMenu = (props: Partial<MenuProps> = {}) =>
  render(<DrawerMenu {...defaultProps} {...props} />);

beforeEach(() => {
  jest.clearAllMocks();
  mockPathname = '/';
  mockPhantomChat = null;
  mockChats = initialChats;
  noTurnRunning();
  setPlatform('ios');
});

afterEach(() => setPlatform(ORIGINAL_OS));

describe('DrawerMenu — collapsed', () => {
  it('keeps Manage models at the top and New chat with Settings pinned in the footer', () => {
    renderMenu();

    expect(screen.getByText('Manage models')).toBeTruthy();
    expect(screen.getByText('New chat')).toBeTruthy();
    expect(screen.getByLabelText('Settings')).toBeTruthy();
  });

  it('opens Settings over the open drawer without stopping a reply running in another chat', () => {
    mockPathname = '/chat/1';
    startTurnInChat(3);
    mockLlmState.activeChatId = 1;
    const onNavigate = jest.fn();
    renderMenu({ onNavigate });

    fireEvent.press(screen.getByTestId('drawer-settings'));

    expect(mockPush).toHaveBeenCalledWith('/settings');
    expect(navigateFeedback).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockInterrupt).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('opens Manage models over the open drawer', () => {
    mockPathname = '/chat/3';
    const onNavigate = jest.fn();
    renderMenu({ onNavigate });

    fireEvent.press(screen.getByText('Manage models'));

    expect(mockPush).toHaveBeenCalledWith('/model-hub');
    expect(navigateFeedback).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockInterrupt).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('renders a search field look-alike instead of the app name', () => {
    renderMenu();

    expect(screen.queryByText('Private Mind')).toBeNull();
    expect(screen.getByText('Search chats...')).toBeTruthy();
    expect(screen.getByTestId('drawer-search-open')).toBeTruthy();
    expect(screen.queryByTestId('drawer-search-input')).toBeNull();
  });

  it('requests the search state when the search icon is pressed', () => {
    const onOpenSearch = jest.fn();
    renderMenu({ onOpenSearch });

    fireEvent.press(screen.getByTestId('drawer-search-open'));

    expect(onOpenSearch).toHaveBeenCalled();
  });

  it('renders chats grouped by relative date', () => {
    renderMenu();

    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.getByText('Yesterday')).toBeTruthy();
    expect(screen.getByText('Pizza recipe')).toBeTruthy();
  });

  it('groups chats against the given now instead of the wall clock', () => {
    const { rerender } = render(<DrawerMenu {...defaultProps} />);
    expect(screen.getByText('Today')).toBeTruthy();

    rerender(<DrawerMenu {...defaultProps} now={mockNow + 30 * HOUR} />);

    expect(screen.queryByText('Today')).toBeNull();
    expect(screen.getByText('Yesterday')).toBeTruthy();
    expect(screen.getByText('2 days ago')).toBeTruthy();
  });

  it('records the scroll offset it was scrolled to', () => {
    const scrollOffsetRef = { current: 0 };
    renderMenu({ scrollOffsetRef });

    fireEvent.scroll(screen.getByTestId('drawer-scroll'), {
      nativeEvent: { contentOffset: { x: 0, y: 120 } },
    });

    expect(scrollOffsetRef.current).toBe(120);
  });

  it('keeps the sections identical between the collapsed and searching states', () => {
    const sectionsOf = (element: React.ReactElement) => {
      const view = render(element);
      const titles = ['Today', 'Yesterday', '2 days ago'].filter(
        (title) => view.queryByText(title) !== null
      );
      view.unmount();
      return titles;
    };

    expect(sectionsOf(<DrawerMenu {...defaultProps} searching />)).toEqual(
      sectionsOf(<DrawerMenu {...defaultProps} />)
    );
  });

  it('starts a phantom chat when New chat is pressed', () => {
    mockPathname = '/model-hub';
    const onNavigate = jest.fn();
    renderMenu({ onNavigate });

    fireEvent.press(screen.getByTestId('drawer-new-chat'));

    expect(mockStartPhantomChat).toHaveBeenCalledWith({}, 'replace');
    expect(onNavigate).toHaveBeenCalled();
  });

  it('refuses New chat while a turn is in flight, instead of interrupting it', () => {
    mockPathname = '/chat/3';
    startTurnInChat(3);
    const onNavigate = jest.fn();
    renderMenu({ onNavigate });

    fireEvent.press(screen.getByTestId('drawer-new-chat'));

    expect(mockStartPhantomChat).not.toHaveBeenCalled();
    expect(mockInterrupt).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: 'Wait for the response to finish or stop it first.',
      })
    );
  });

  it('only closes the drawer when already on the new chat screen', () => {
    mockPhantomChat = { id: 4 };
    mockPathname = '/chat/4';
    const onNavigate = jest.fn();
    renderMenu({ onNavigate });

    fireEvent.press(screen.getByTestId('drawer-new-chat'));

    expect(mockStartPhantomChat).not.toHaveBeenCalled();
    expect(onNavigate).toHaveBeenCalled();
  });

  it('counts New chat on the new chat screen as entering a new chat for the update sheet', () => {
    mockPhantomChat = { id: 4 };
    mockPathname = '/chat/4';
    const before = useModelUpdateSheetStore.getState().newChatEntries;
    renderMenu();

    fireEvent.press(screen.getByTestId('drawer-new-chat'));

    expect(useModelUpdateSheetStore.getState().newChatEntries).toBe(before + 1);
  });

  it('starts a phantom chat when a forked chat claimed the phantom id', () => {
    mockPhantomChat = { id: 3 };
    mockPathname = '/chat/3';
    renderMenu();

    fireEvent.press(screen.getByTestId('drawer-new-chat'));

    expect(mockStartPhantomChat).toHaveBeenCalledWith({}, 'replace');
  });

  it('navigates to the chat when an item is pressed', () => {
    renderMenu();

    fireEvent.press(screen.getByTestId('drawer-chat-1'));

    expect(mockReplace).toHaveBeenCalledWith('/chat/1');
  });
});

describe('DrawerMenu — while a turn is in flight', () => {
  const TURN_IN_FLIGHT_TOAST = expect.objectContaining({
    text1: 'Wait for the response to finish or stop it first.',
  });

  const looksDisabled = (testID: string) =>
    screen.getByTestId(testID).props.accessibilityState?.disabled === true;

  beforeEach(() => {
    mockPathname = '/chat/3';
    startTurnInChat(3);
  });

  it('refuses to switch to another chat, instead of interrupting the reply', () => {
    const onNavigate = jest.fn();
    renderMenu({ onNavigate });

    fireEvent.press(screen.getByTestId('drawer-chat-1'));

    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockInterrupt).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(TURN_IN_FLIGHT_TOAST);
  });

  it('leaves the reply running when the row of the chat on screen is pressed', () => {
    renderMenu();

    fireEvent.press(screen.getByTestId('drawer-chat-3'));

    expect(mockInterrupt).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('greys out every way of leaving the chat, and not the chat that is answering', () => {
    renderMenu();

    expect(looksDisabled('drawer-chat-1')).toBe(true);
    expect(looksDisabled('drawer-chat-2')).toBe(true);
    expect(looksDisabled('drawer-new-chat')).toBe(true);
    expect(looksDisabled('drawer-manage-models')).toBe(true);
    expect(looksDisabled('drawer-settings')).toBe(true);
    expect(looksDisabled('drawer-chat-3')).toBe(false);
  });

  it('refuses Settings, where the reply could be changed under itself', () => {
    renderMenu();

    fireEvent.press(screen.getByTestId('drawer-settings'));

    expect(mockPush).not.toHaveBeenCalled();
    expect(navigateFeedback).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(TURN_IN_FLIGHT_TOAST);
  });

  it('refuses Manage models, where the answering model could be removed', () => {
    renderMenu();

    fireEvent.press(screen.getByTestId('drawer-manage-models'));

    expect(mockPush).not.toHaveBeenCalled();
    expect(navigateFeedback).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(TURN_IN_FLIGHT_TOAST);
  });

  it('leaves search open to use, since it stays in the list', () => {
    const onOpenSearch = jest.fn();
    renderMenu({ onOpenSearch });

    fireEvent.press(screen.getByLabelText('Search chats'));

    expect(onOpenSearch).toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('says so on its own side of the fold, where the tap was', () => {
    render(
      <OnFoldSide side="left">
        <DrawerMenu {...defaultProps} />
      </OnFoldSide>
    );

    fireEvent.press(screen.getByTestId('drawer-chat-1'));

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ props: { foldSide: 'left' } })
    );
  });

  it('refuses a chat found through search too', () => {
    renderMenu({ searching: true, search: 'pizza' });

    fireEvent.press(screen.getByTestId('drawer-chat-1'));

    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(TURN_IN_FLIGHT_TOAST);
  });

  it('still opens the chat menu on a long press, which does not leave the chat', () => {
    renderMenu();

    fireEvent(screen.getByTestId('drawer-chat-1'), 'longPress');

    expect(mockToast).not.toHaveBeenCalled();
    expect(mockInterrupt).not.toHaveBeenCalled();
  });

  it('greys nothing out while no reply is being written', () => {
    noTurnRunning();
    renderMenu();

    expect(looksDisabled('drawer-chat-1')).toBe(false);
    expect(looksDisabled('drawer-new-chat')).toBe(false);
    expect(looksDisabled('drawer-manage-models')).toBe(false);
    expect(looksDisabled('drawer-settings')).toBe(false);
  });

  it('lets chats be switched again once the reply has finished', () => {
    const { rerender } = renderMenu();

    noTurnRunning();
    rerender(<DrawerMenu {...defaultProps} search=" " />);
    fireEvent.press(screen.getByTestId('drawer-chat-1'));

    expect(mockReplace).toHaveBeenCalledWith('/chat/1');
    expect(mockToast).not.toHaveBeenCalled();
  });
});

describe('DrawerMenu — scroll position', () => {
  const rerenderOnStoreUpdate = (
    rerender: (element: React.ReactElement) => void,
    scrollOffsetRef: { current: number }
  ) =>
    rerender(
      <DrawerMenu
        {...defaultProps}
        onChangeSearch={jest.fn()}
        scrollOffsetRef={scrollOffsetRef}
      />
    );

  const sendIn = (chatId: number) => {
    mockChats = mockChats.map((chat) =>
      chat.id === chatId ? { ...chat, lastUsed: mockNow } : chat
    );
  };

  it('returns to the top after a message moves the open chat up the list', () => {
    mockPathname = '/chat/3';
    const scrollOffsetRef = { current: 400 };
    const { rerender } = renderMenu({ scrollOffsetRef });

    sendIn(3);
    rerenderOnStoreUpdate(rerender, scrollOffsetRef);

    expect(scrollOffsetRef.current).toBe(0);
  });

  it('keeps the position when only opening another chat', () => {
    mockPathname = '/chat/3';
    const scrollOffsetRef = { current: 400 };
    const { rerender } = renderMenu({ scrollOffsetRef });

    mockPathname = '/chat/2';
    rerenderOnStoreUpdate(rerender, scrollOffsetRef);

    expect(scrollOffsetRef.current).toBe(400);
  });

  it('keeps the position when a chat other than the open one is used', () => {
    mockPathname = '/chat/3';
    const scrollOffsetRef = { current: 400 };
    const { rerender } = renderMenu({ scrollOffsetRef });

    sendIn(2);
    rerenderOnStoreUpdate(rerender, scrollOffsetRef);

    expect(scrollOffsetRef.current).toBe(400);
  });
});

describe('DrawerMenu — searching', () => {
  it('lifts only the list above the keyboard, leaving the footer at the screen edge', () => {
    jest
      .spyOn(
        require('react-native-keyboard-controller'),
        'useReanimatedKeyboardAnimation'
      )
      .mockReturnValue({ height: { get: () => -300 } });

    renderMenu({
      searching: true,
      searchExpansion: { get: () => 1 } as never,
    });

    const listArea = screen.getByTestId('drawer-list-area');
    expect(StyleSheet.flatten(listArea.props.style).paddingBottom).toBe(300);
    expect(within(listArea).queryByTestId('drawer-new-chat')).toBeNull();
  });

  it('shows the search field and back button instead of the search icon', () => {
    renderMenu({ searching: true });

    expect(screen.getByTestId('drawer-search-back')).toBeTruthy();
    expect(screen.getByTestId('drawer-search-input')).toBeTruthy();
    expect(screen.queryByTestId('drawer-search-open')).toBeNull();
  });

  it('opens the list at the offset the drawer was scrolled to', () => {
    const scrollOffsetRef = { current: 120 };
    renderMenu({ searching: true, scrollOffsetRef });

    expect(screen.getByTestId('drawer-scroll').props.contentOffset).toEqual({
      x: 0,
      y: 120,
    });
  });

  it('does not record the offset of a filtered list', () => {
    const scrollOffsetRef = { current: 120 };
    renderMenu({
      searching: true,
      search: 'meeting',
      scrollOffsetRef,
    });

    fireEvent.scroll(screen.getByTestId('drawer-scroll'), {
      nativeEvent: { contentOffset: { x: 0, y: 0 } },
    });

    expect(scrollOffsetRef.current).toBe(120);
  });

  it('keeps Manage models while the query is still empty, without the footer', () => {
    renderMenu({ searching: true });

    expect(screen.getByText('Manage models')).toBeTruthy();
    expect(screen.queryByTestId('drawer-new-chat')).toBeNull();
    expect(screen.queryByLabelText('Settings')).toBeNull();
  });

  it('hides the navigation items once a query is typed, leaving only results', () => {
    renderMenu({ searching: true, search: 'pizza' });

    expect(screen.queryByText('New chat')).toBeNull();
    expect(screen.queryByText('Manage models')).toBeNull();
    expect(screen.queryByLabelText('Settings')).toBeNull();
    expect(screen.getByText('Pizza recipe')).toBeTruthy();
  });

  it('brings the navigation back when the query is cleared', () => {
    const { rerender } = renderMenu({ searching: true, search: 'pizza' });
    expect(screen.queryByText('Manage models')).toBeNull();

    rerender(
      <DrawerMenu
        {...defaultProps}
        searching
        search=""
        onNavigate={jest.fn()}
      />
    );

    expect(screen.getByText('Manage models')).toBeTruthy();
  });

  it('filters the chat list by the query', () => {
    renderMenu({ searching: true, search: 'rome' });

    expect(screen.getByText('Trip to Rome')).toBeTruthy();
    expect(screen.queryByText('Pizza recipe')).toBeNull();
    expect(screen.queryByText('Today')).toBeNull();
  });

  it('matches case-insensitively and ignores surrounding whitespace', () => {
    renderMenu({ searching: true, search: '  PIZZA  ' });

    expect(screen.getByText('Pizza recipe')).toBeTruthy();
    expect(screen.queryByText('Trip to Rome')).toBeNull();
  });

  it('shows an empty state when nothing matches', () => {
    renderMenu({ searching: true, search: 'nonexistent' });

    expect(screen.getByText('No chats match "nonexistent"')).toBeTruthy();
    expect(screen.getByText('Start new chat')).toBeTruthy();
  });

  it('starts a new chat from the empty state', () => {
    const onNavigate = jest.fn();
    renderMenu({
      searching: true,
      search: 'nonexistent',
      onNavigate,
    });

    fireEvent.press(screen.getByText('Start new chat'));

    expect(mockStartPhantomChat).toHaveBeenCalledWith({}, 'replace');
    expect(onNavigate).toHaveBeenCalled();
  });

  it('closes the search state from the back button', () => {
    const onCloseSearch = jest.fn();
    renderMenu({ searching: true, onCloseSearch });

    fireEvent.press(screen.getByTestId('drawer-search-back'));

    expect(onCloseSearch).toHaveBeenCalled();
  });
});

describe('DrawerMenu — context menu', () => {
  const longPressChat = (chatId: number, rowY = 120) => {
    fireEvent(screen.getByTestId(`drawer-chat-${chatId}`), 'longPress');
    const [row] = screen.UNSAFE_root.findAll(
      (node) => node.instance?.measureInWindow?.mock?.calls.length > 0
    );
    const reportRowPosition = row.instance.measureInWindow.mock.calls.at(-1)[0];
    act(() => reportRowPosition(16, rowY, 280, 44));
  };

  it('opens the chat menu for the long-pressed chat', () => {
    renderMenu();

    longPressChat(1);

    expect(screen.getByTestId('chat-menu')).toBeTruthy();
    expect(screen.getAllByText('Pizza recipe')).toHaveLength(2);
    expect(screen.getByText('Share')).toBeTruthy();
    expect(screen.getByText('Delete chat')).toBeTruthy();
  });

  it('does not open the chat menu on a plain press', () => {
    renderMenu();

    fireEvent.press(screen.getByTestId('drawer-chat-1'));

    expect(screen.queryByTestId('chat-menu')).toBeNull();
  });

  it('opens the menu beside the row that was pressed', () => {
    renderMenu();

    longPressChat(1, 120);

    let node = screen.getByTestId('chat-menu').parent;
    while (node && StyleSheet.flatten(node.props.style)?.top === undefined) {
      node = node.parent;
    }
    expect(StyleSheet.flatten(node?.props.style)).toEqual(
      expect.objectContaining({ top: 120 + 44 + 8, left: 16 })
    );
  });

  it('reports the menu as active so the search state is not torn down', () => {
    const onMenuActiveChange = jest.fn();

    renderMenu({ searching: true, onMenuActiveChange });

    longPressChat(1);

    expect(onMenuActiveChange).toHaveBeenCalledWith(true);
  });
});
