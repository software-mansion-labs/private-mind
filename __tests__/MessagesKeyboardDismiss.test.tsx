import React from 'react';
import { DeviceEventEmitter, Keyboard, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import Messages from '../components/chat-screen/Messages';
import type { Message } from '../database/chatRepository';

const mockLongPressStarts: (() => void)[] = [];

jest.mock('react-native-gesture-handler', () => {
  const longPress = () => {
    const gesture = {
      enabled: () => gesture,
      minDuration: () => gesture,
      onStart: (start: () => void) => {
        mockLongPressStarts.push(start);
        return gesture;
      },
    };
    return gesture;
  };
  return {
    Gesture: { LongPress: longPress },
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  };
});
jest.mock('react-native-keyboard-controller', () => {
  const { ScrollView } = require('react-native');
  return {
    KeyboardChatScrollView: (props: object) => (
      <ScrollView {...props} testID="message-list" />
    ),
  };
});
jest.mock('../constants/chat-screen', () => ({
  ...jest.requireActual('../constants/chat-screen'),
  SUPPORTS_USER_ACTION_MENU: true,
}));
jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));
jest.mock('../components/drawer/SidebarContext', () => ({
  useSidebar: () => ({ railMirrorInset: { get: () => 0 } }),
}));
jest.mock('../components/chat-screen/useKeyboardLift', () => ({
  useKeyboardLift: () => ({ value: 0, get: () => 0 }),
}));
jest.mock('../components/chat-screen/useSendKeyboardFreeze', () => ({
  useSendKeyboardFreeze: () => ({
    frozen: { value: false },
    arm: jest.fn(),
    release: jest.fn(),
  }),
}));
jest.mock('../components/chat-screen/MessageItem', () => () => null);
jest.mock('../components/chat-screen/ScrollToLatestButton', () => () => null);
jest.mock('../components/chat-screen/SourcesSheet', () => () => null);
jest.mock('../components/chat-screen/OnDeviceNote', () => () => null);
jest.mock('../components/chat-screen/EdgeFade', () => ({
  EdgeFade: () => null,
}));
jest.mock('../components/chat-screen/GlassScrollEdge', () => ({
  GlassScrollEdge: () => null,
}));
jest.mock('../utils/Feedback', () => ({ Feedback: { longPress: jest.fn() } }));

const history = [
  { id: 1, chatId: 1, role: 'user', content: 'Hello', timestamp: 0 },
  { id: 2, chatId: 1, role: 'assistant', content: 'Hi there', timestamp: 0 },
] as Message[];

const floatingKeyboard = {
  endCoordinates: { screenX: 0, screenY: 760, width: 360, height: 0 },
};

const renderMessages = (onUserActionMenuChange = jest.fn()) =>
  render(
    <Messages
      chatHistory={history}
      extraContentPadding={{ value: 0, get: () => 0 } as never}
      isGenerating={false}
      turnInFlight={false}
      bottomOffset={0}
      chatBarInset={80}
      topInset={60}
      onUserActionMenuChange={onUserActionMenuChange}
    />
  );

const showFloatingKeyboard = () =>
  act(() => {
    DeviceEventEmitter.emit('keyboardDidShow', floatingKeyboard);
  });

const hideKeyboard = () =>
  act(() => {
    DeviceEventEmitter.emit('keyboardDidHide', floatingKeyboard);
    jest.advanceTimersByTime(500);
  });

const reportMeasuredMessage = () => {
  const [row] = screen.UNSAFE_root.findAll(
    (node) => node.instance?.measureInWindow?.mock?.calls.length > 0
  );
  const report = row.instance.measureInWindow.mock.calls.at(-1)[0];
  act(() => report(200, 300, 100, 40));
};

describe('Messages with a floating keyboard that reports zero height', () => {
  let dismiss: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.replaceProperty(Platform, 'OS', 'android');
    mockLongPressStarts.length = 0;
    dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
  });

  afterEach(() => {
    hideKeyboard();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('dismisses the keyboard when a touch in the list ends', () => {
    renderMessages();
    showFloatingKeyboard();

    fireEvent(screen.getByTestId('message-list'), 'touchEnd');

    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('dismisses the keyboard on long press and opens the menu once it hides', () => {
    const onMenuChange = jest.fn();
    renderMessages(onMenuChange);
    showFloatingKeyboard();
    onMenuChange.mockClear();

    act(() => mockLongPressStarts[0]());

    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(onMenuChange).not.toHaveBeenCalled();

    hideKeyboard();
    reportMeasuredMessage();

    expect(onMenuChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ isOpen: true })
    );
  });
});
