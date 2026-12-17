import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: { ...require('../styles/colors').lightTheme },
  }),
}));

import ChatTitle from '../components/chat-screen/ChatTitle';
import { MIXED_CHAT_LABEL } from '../constants/hosted-models';
import type { Message } from '../database/chatRepository';
import type { Model } from '../database/modelRepository';
import { useLLMStore } from '../store/llmStore';
import { useModelStore } from '../store/modelStore';
import { hostedModelRecord } from '../utils/hostedModel';

const TITLE = 'What are the latest space exploration news?';
const MAX_WIDTH = 266;
const ELLIPSIS_WIDTH = 13;
const HIDDEN = { includeHiddenElements: true };

const lines = (...texts: string[]) => ({
  nativeEvent: { lines: texts.map((text) => ({ text })) },
});

const renderMeasured = () => {
  const screen = render(
    <ChatTitle title={TITLE} onPress={jest.fn()} maxWidth={MAX_WIDTH} />
  );
  act(() => {
    fireEvent(screen.getByTestId('chat-title-ellipsis', HIDDEN), 'layout', {
      nativeEvent: { layout: { width: ELLIPSIS_WIDTH } },
    });
  });
  return screen;
};

describe('ChatTitle', () => {
  it('looks for the cut in the width left beside the ellipsis', () => {
    const { getByTestId } = renderMeasured();

    const wholeWidth = getByTestId('chat-title-whole', HIDDEN).props.style[1]
      .width;

    expect(getByTestId('chat-title-cut', HIDDEN).props.style).toContainEqual({
      width: wholeWidth - ELLIPSIS_WIDTH,
    });
  });

  it('drops a last word that fits only without the ellipsis', () => {
    const { getByTestId, getByText } = renderMeasured();

    act(() => {
      fireEvent(
        getByTestId('chat-title-whole', HIDDEN),
        'textLayout',
        lines('What are the latest space ', 'exploration news?')
      );
      fireEvent(
        getByTestId('chat-title-cut', HIDDEN),
        'textLayout',
        lines('What are the latest ', 'space exploration news?')
      );
    });

    expect(getByText('What are the latest\u2026')).toBeTruthy();
  });

  it('keeps a title whole when it fits, however it wraps beside the ellipsis', () => {
    const { getByTestId, getByText } = renderMeasured();

    act(() => {
      fireEvent(
        getByTestId('chat-title-whole', HIDDEN),
        'textLayout',
        lines(TITLE)
      );
      fireEvent(
        getByTestId('chat-title-cut', HIDDEN),
        'textLayout',
        lines('What are the latest space exploration ', 'news?')
      );
    });

    expect(getByText(TITLE)).toBeTruthy();
  });

  it('shows a shield beside the title', () => {
    const { getByTestId } = render(<ChatTitle title="Lisbon weekend" />);

    expect(getByTestId('chat-title-shield')).toBeTruthy();
  });

  it('tells screen readers the chat runs on this device', () => {
    const { getByRole } = render(
      <ChatTitle title="Lisbon weekend" onPress={jest.fn()} />
    );

    expect(getByRole('button').props.accessibilityLabel).toBe(
      'Lisbon weekend. Private, runs on this device. Chat options'
    );
  });
});

describe('the privacy shield', () => {
  const connected = {
    ...hostedModelRecord('http://10.0.0.2:11434/v1', 'gemma3:27b'),
    id: 7,
  } as Model;
  const answerFrom = (modelName: string) =>
    ({
      id: 2,
      chatId: 1,
      role: 'assistant',
      content: 'hi',
      modelName,
    }) as Message;

  afterEach(() => {
    useModelStore.setState({ models: [] });
    useLLMStore.setState({ activeChatMessages: [] });
  });

  it('stands beside the title while every answer came from the phone', () => {
    useModelStore.setState({ models: [connected] });
    useLLMStore.setState({ activeChatMessages: [answerFrom('LFM 3 1.7B')] });

    const { getByTestId } = renderMeasured();

    expect(getByTestId('chat-title-shield', HIDDEN)).toBeTruthy();
  });

  it('goes away once an answer in the chat came from a connected model', () => {
    useModelStore.setState({ models: [connected] });
    useLLMStore.setState({
      activeChatMessages: [answerFrom(connected.modelName)],
    });

    const { queryByTestId, getByLabelText } = renderMeasured();

    expect(queryByTestId('chat-title-shield', HIDDEN)).toBeNull();
    expect(getByLabelText(new RegExp(MIXED_CHAT_LABEL))).toBeTruthy();
  });
});
