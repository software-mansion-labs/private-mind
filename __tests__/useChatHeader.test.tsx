import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { render, renderHook, screen } from '@testing-library/react-native';

const mockSetOptions = jest.fn();

jest.mock('expo-router', () => ({
  useNavigation: () => ({ setOptions: mockSetOptions }),
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn() }),
  usePathname: () => '/chat/42',
}));

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 402, height: 874, scale: 3, fontScale: 1 }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn(() => ({})) }));

jest.mock('../context/VectorStoreContext', () => ({
  useVectorStore: jest.fn(() => ({ vectorStore: null })),
}));

jest.mock('../store/chatStore', () => ({
  useChatStore: jest.fn(() => ({
    getChatById: () => ({ id: 42, title: 'Weekend in London' }),
    renameChat: jest.fn(),
    deleteChat: jest.fn(),
  })),
}));

import useChatHeader from '../hooks/useChatHeader';
import MeasuredHeaderTitle from '../components/chat-screen/MeasuredHeaderTitle';
import OnDevicePill from '../components/chat-screen/OnDevicePill';
import { headerTitleMaxWidth } from '../constants/chat-screen';

const renderChatHeader = () =>
  renderHook(() =>
    useChatHeader({
      chatId: 42,
      isEmpty: false,
    })
  );

beforeEach(() => mockSetOptions.mockClear());

const runOn = (os: typeof Platform.OS) => {
  const original = Platform.OS;
  beforeAll(() => {
    Platform.OS = os;
  });
  afterAll(() => {
    Platform.OS = original;
  });
};

describe('the native header on iOS', () => {
  runOn('ios');

  it('hands the drawer toggle and new chat to the native header', () => {
    const { result } = renderChatHeader();

    expect(result.current.nativeHeader?.leftItems).toEqual([
      expect.objectContaining({ identifier: 'drawer-toggle' }),
    ]);
    expect(result.current.nativeHeader?.rightItems).toEqual([
      expect.objectContaining({ identifier: 'new-chat-header-button' }),
    ]);
  });

  it('titles the header buttons so iOS can show them in the overflow menu and the vertical bar', () => {
    const { result } = renderChatHeader();

    expect(result.current.nativeHeader?.leftItems[0]).toMatchObject({
      title: 'Chats',
    });
    expect(result.current.nativeHeader?.rightItems[0]).toMatchObject({
      title: 'New chat',
    });
  });

  it('leaves the JS drawer header alone', () => {
    renderChatHeader();

    expect(mockSetOptions).not.toHaveBeenCalled();
  });

  it('shows the on-device pill as the title of a chat not saved yet', () => {
    const { result } = renderHook(() =>
      useChatHeader({ chatId: 42, isEmpty: true, hideTitle: true })
    );

    const slot = result.current.nativeHeader?.title as React.ReactElement<{
      children: React.ReactElement;
    }>;
    expect(slot.type).toBe(MeasuredHeaderTitle);
    expect(slot.props.children.type).toBe(OnDevicePill);
  });
});

describe('the JS header on Android', () => {
  runOn('android');

  it('keeps the native header off', () => {
    const { result } = renderChatHeader();

    expect(result.current.nativeHeader).toBeNull();
  });

  it('caps the title container at the width left beside the buttons', () => {
    renderChatHeader();

    expect(mockSetOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        headerTitleContainerStyle: {
          maxWidth: headerTitleMaxWidth(402, { left: 0, right: 0 }),
        },
      })
    );
  });

  it('does not leave the title to the slot React Navigation reserves', () => {
    renderChatHeader();

    const { headerTitleContainerStyle } = mockSetOptions.mock.calls[0]![0];

    expect(headerTitleContainerStyle.maxWidth).toBeGreaterThan(
      402 - (80 + 16) * 2
    );
  });
});

describe('the JS header title in a chat not saved yet', () => {
  runOn('android');

  const headerTitleOf = (hideTitle: boolean) => {
    renderHook(() =>
      useChatHeader({
        chatId: 42,
        isEmpty: true,
        hideTitle,
      })
    );
    const { headerTitle } = mockSetOptions.mock.calls.at(-1)![0];
    return headerTitle();
  };

  it('shows the on-device pill in place of a title', () => {
    expect((headerTitleOf(true) as React.ReactElement).type).toBe(OnDevicePill);
  });

  it('keeps the title in a saved chat', () => {
    expect(headerTitleOf(false)).not.toBeNull();
  });
});

describe('the on-device pill in the header', () => {
  const pillOpacity = (reveal: number) => {
    render(
      <OnDevicePill
        reveal={{ get: () => reveal } as unknown as SharedValue<number>}
      />
    );
    return (
      StyleSheet.flatten(
        screen.getByTestId('on-device-pill-reveal').props.style
      ) as { opacity: number }
    ).opacity;
  };

  it('waits for the new chat animation before it shows', () => {
    expect(pillOpacity(0)).toBe(0);
  });

  it('shows once the animation reveals it', () => {
    expect(pillOpacity(1)).toBe(1);
  });
});
