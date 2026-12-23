import React from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { act, render, screen } from '@testing-library/react-native';
import ChatBackdrop from '../components/chat-screen/ChatBackdrop';
import {
  GRADIENT_EXIT_MS,
  forgetGradientRuns,
} from '../components/chat-screen/gradientHandoff';
import { useChatScreenLayout } from '../components/chat-screen/useChatScreenLayout';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

const mockBackgroundMounted = jest.fn();
jest.mock('../components/chat-screen/NewChatBackground', () => {
  const { useEffect } = require('react');
  const NewChatBackground = () => {
    useEffect(() => {
      mockBackgroundMounted();
    }, []);
    return null;
  };
  return { NewChatBackground };
});

const Screen = ({ isEmpty }: { isEmpty: boolean }) => {
  const { topFadeStyle } = useChatScreenLayout({ isEmpty, headerHeight: 103 });
  return <Animated.View testID="header-tint" style={topFadeStyle} />;
};

const chatRoute = (chatId: number, isEmpty: boolean) => (
  <ChatBackdrop startsBehindNewChat={false}>
    <Screen key={chatId} isEmpty={isEmpty} />
  </ChatBackdrop>
);

const styleOf = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style);

describe('the backdrop behind a chat', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockBackgroundMounted.mockClear();
    forgetGradientRuns();
  });

  afterEach(() => jest.useRealTimers());

  it('keeps one gradient while the cleared chat is replaced by the new one', () => {
    const { rerender } = render(chatRoute(1, false));
    rerender(chatRoute(1, true));
    rerender(chatRoute(2, true));

    expect(screen.getByTestId('new-chat-gradient')).toBeTruthy();
    expect(mockBackgroundMounted).toHaveBeenCalledTimes(1);
  });

  it('removes the gradient once it has faded out behind a chat with messages', () => {
    const { rerender } = render(chatRoute(1, true));
    rerender(chatRoute(2, false));
    expect(screen.getByTestId('new-chat-gradient')).toBeTruthy();

    act(() => jest.advanceTimersByTime(GRADIENT_EXIT_MS * 2));
    expect(screen.queryByTestId('new-chat-gradient')).toBeNull();
  });

  it('tints the header with the same progress that fades the gradient', () => {
    render(
      <ChatBackdrop startsBehindNewChat>
        <Screen isEmpty />
      </ChatBackdrop>
    );

    expect(styleOf('new-chat-gradient')).toMatchObject({
      opacity: 1,
      transform: [{ translateY: 0 }, { scale: 1 }],
    });
    expect(styleOf('header-tint').opacity).toBe(1);
  });
});
