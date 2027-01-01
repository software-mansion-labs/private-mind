import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

import ChatTitle from '../components/chat-screen/ChatTitle';
import OnDevicePill, {
  ON_DEVICE_PILL,
} from '../components/chat-screen/OnDevicePill';
import {
  DOCUMENT_QUESTIONS_LEAVE_LABEL,
  HARD_QUESTIONS_LEAVE_LABEL,
} from '../constants/hosted-models';
import type { Chat } from '../database/chatRepository';
import type { Model } from '../database/modelRepository';
import { useAnsweringModelStore } from '../store/answeringModelStore';
import { useChatStore } from '../store/chatStore';
import { useLLMStore } from '../store/llmStore';
import { useModelStore } from '../store/modelStore';
import { useSettingsStore } from '../store/settingsStore';

const onPhone = { id: 1, modelPath: 'file:///models/small.pte' } as Model;
const onComputer = {
  id: 2,
  modelPath: 'hosted:http://192.168.1.20:11434/v1',
} as Model;

beforeEach(() => {
  useSettingsStore.setState(useSettingsStore.getInitialState());
  useModelStore.setState({ models: [onPhone, onComputer] });
  useAnsweringModelStore.setState({ model: onPhone });
  useChatStore.setState({ chats: [], phantomChat: null });
  useLLMStore.setState({ activeChatId: null, activeChatMessages: [] });
});

afterEach(() => {
  useModelStore.setState({ models: [] });
  useAnsweringModelStore.setState({ model: null });
});

describe('the pill of a new chat', () => {
  it('promises a private chat while nothing can leave the phone', () => {
    const { getByText, getByTestId } = render(<OnDevicePill />);

    expect(getByText(ON_DEVICE_PILL)).toBeTruthy();
    expect(getByTestId('on-device-pill')).toBeTruthy();
  });

  it('says hard questions may leave once the person switched that on', () => {
    useSettingsStore.getState().setSendsHardQuestionsToBiggerModel(true);

    const { getByText, queryByText } = render(<OnDevicePill />);

    expect(getByText(HARD_QUESTIONS_LEAVE_LABEL)).toBeTruthy();
    expect(queryByText(ON_DEVICE_PILL)).toBeNull();
  });

  it('says documents go to the computer once the new chat has a source', () => {
    useChatStore.setState({
      phantomChat: { id: 0, enabledSources: [4] } as Chat,
    });

    const { getByText } = render(<OnDevicePill />);

    expect(getByText(DOCUMENT_QUESTIONS_LEAVE_LABEL)).toBeTruthy();
  });
});

describe('the title of a chat whose questions may leave the phone', () => {
  beforeEach(() => {
    useChatStore.setState({ chats: [{ id: 3 } as Chat] });
    useLLMStore.setState({ activeChatId: 3 });
    useSettingsStore.getState().setSendsHardQuestionsToBiggerModel(true);
  });

  it('tells screen readers that hard questions may leave', () => {
    const { getByRole } = render(
      <ChatTitle title="Lisbon weekend" onPress={jest.fn()} />
    );

    expect(getByRole('button').props.accessibilityLabel).toBe(
      `Lisbon weekend. ${HARD_QUESTIONS_LEAVE_LABEL}. Chat options`
    );
  });

  it('drops the shield', () => {
    const { queryByTestId } = render(<ChatTitle title="Lisbon weekend" />);

    expect(queryByTestId('chat-title-shield')).toBeNull();
  });
});
