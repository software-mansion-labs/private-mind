import React from 'react';
import { render, screen } from '@testing-library/react-native';
import type { Model } from '../database/modelRepository';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

const mockDb = {};
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

jest.mock('expo-router', () => ({ useIsFocused: () => true }));

jest.mock('expo-router/react-navigation', () => ({
  useHeaderHeight: () => 103,
}));

jest.mock('../context/VectorStoreContext', () => ({
  useVectorStore: () => ({ vectorStore: null, embeddings: null }),
}));

jest.mock('../components/chat-screen/useKeyboardLift', () => ({
  useKeyboardLift: () => ({ value: 0 }),
}));

jest.mock('../hooks/useChatSettings', () => ({
  __esModule: true,
  default: () => ({ settings: {}, setSetting: jest.fn() }),
}));

jest.mock('../hooks/useChatBranching', () => ({
  __esModule: true,
  default: () => ({
    branchMarkers: [],
    handleForkMessage: jest.fn(),
    handleBranchMarkerPress: jest.fn(),
  }),
}));

jest.mock('../hooks/useLegacyChatNotice', () => ({
  useLegacyChatNotice: jest.fn(),
}));

jest.mock('../components/chat-screen/useSendChatMessage', () => ({
  useSendChatMessage: () => jest.fn(),
}));

jest.mock('../components/chat-screen/useChatScreenActions', () => ({
  useChatScreenActions: () => ({
    handleThinkingToggle: jest.fn(),
    thinkingEnabled: false,
    handleWebSearchToggle: jest.fn(),
    handleSelectPrompt: jest.fn(),
    webSearchEnabled: false,
  }),
}));

jest.mock('../components/chat-screen/Messages', () => {
  const { forwardRef } = require('react');
  const { View } = require('react-native');
  const Messages = forwardRef(
    ({ turnFooter }: { turnFooter?: React.ReactNode }, _ref: unknown) => (
      <View>{turnFooter}</View>
    )
  );
  Messages.displayName = 'Messages';
  return { __esModule: true, default: Messages };
});

jest.mock('../components/chat-screen/ChatBar', () => {
  const { forwardRef } = require('react');
  const ChatBar = forwardRef(() => null);
  ChatBar.displayName = 'ChatBar';
  return { __esModule: true, default: ChatBar };
});

jest.mock('../components/bottomSheets/ModelSelectSheet', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../components/chat-screen/ReadAloudPlaybackControl', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../components/bottomSheets/ReadAloudDownloadSheet', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../utils/startPhantomChat', () => ({
  startPhantomChat: jest.fn(() => Promise.resolve()),
}));

jest.mock('../components/chat-screen/useChatScreenLayout', () => {
  const actual = jest.requireActual(
    '../components/chat-screen/useChatScreenLayout'
  );
  return {
    useChatScreenLayout: (options: unknown) => ({
      ...actual.useChatScreenLayout(options),
      rootFrame: { x: 0, y: 0, height: 844 },
    }),
  };
});

jest.mock('../components/chat-screen/NewChatHero', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: () => <View testID="hero" /> };
});

jest.mock('../components/chat-screen/NewChatSwarm', () => {
  const { View } = require('react-native');
  return {
    ...jest.requireActual('../components/chat-screen/NewChatSwarm'),
    __esModule: true,
    default: () => <View testID="swarm" />,
  };
});

import ChatScreen from '../components/chat-screen/ChatScreen';
import type { Chat, Message } from '../database/chatRepository';
import { useLLMStore } from '../store/llmStore';

const CHAT_ID = 5;
const qwen = { id: 1, modelName: 'Qwen', isDownloaded: true } as Model;
const savedChat: Chat = {
  id: CHAT_ID,
  modelId: qwen.id,
  title: 'Hi',
  lastUsed: 0,
};
const earlierTurn = [
  { id: 1, chatId: CHAT_ID, role: 'user', content: 'Say hi', timestamp: 1 },
] as Message[];

const chatScreen = (chat: Chat | undefined, messageHistory: Message[]) => (
  <ChatScreen
    chatId={CHAT_ID}
    chat={chat}
    messageHistory={messageHistory}
    model={qwen}
  />
);

describe('the swarm on a chat screen', () => {
  it('plays on a new chat that is not in the store yet', () => {
    useLLMStore.setState({ activeChatId: null });
    render(chatScreen(undefined, []));
    expect(screen.getByTestId('swarm')).toBeTruthy();
  });

  it('leaves the swarm to the new chat when a saved chat clears for it', () => {
    useLLMStore.setState({ activeChatId: CHAT_ID });
    const { rerender } = render(chatScreen(savedChat, earlierTurn));

    useLLMStore.setState({ activeChatId: null });
    rerender(chatScreen(savedChat, []));

    expect(screen.getByTestId('hero')).toBeTruthy();
    expect(screen.queryByTestId('swarm')).toBeNull();
  });
});
