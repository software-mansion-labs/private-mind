import React from 'react';
import { render, screen } from '@testing-library/react-native';
import SettingsScreen from '../app/(drawer)/settings';
import { hasReadAloudRam } from '../utils/readAloudSupport';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('react-native-gesture-handler', () => {
  const { Pressable, ScrollView } = require('react-native');
  return { Pressable, ScrollView };
});

jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('expo-router/react-navigation', () => ({
  useHeaderHeight: () => 0,
}));

jest.mock('../hooks/useDefaultHeader', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../hooks/useConfirm', () => ({
  useConfirm: () => ({ confirm: jest.fn(), ConfirmElement: null }),
}));

jest.mock('../hooks/useImportChat', () => ({
  useImportChat: () => jest.fn(),
}));

jest.mock('../context/VectorStoreContext', () => ({
  useVectorStore: () => ({ vectorStore: null }),
}));

jest.mock('../components/chat-screen/GlassScrollEdge', () => ({
  GlassScrollEdge: () => null,
}));

jest.mock('../store/chatStore', () => ({
  useChatStore: (select: (state: unknown) => unknown) =>
    select({ deleteAllChats: jest.fn() }),
}));

jest.mock('../store/llmStore', () => ({
  useLLMStore: { getState: jest.fn() },
}));

jest.mock('../store/settingsStore', () => ({
  useSettingsStore: (select: (state: unknown) => unknown) =>
    select({
      showPerformanceMetrics: false,
      setShowPerformanceMetrics: jest.fn(),
      themePreference: 'system',
      setThemePreference: jest.fn(),
    }),
}));

jest.mock('../utils/readAloudSupport', () => ({
  hasReadAloudRam: jest.fn(() => true),
  isReadAloudAllowed: jest.fn(() => false),
  currentSpeedVerdict: jest.fn(() => 'too-slow'),
}));

describe('the Listen to answers entry in Settings', () => {
  it('stays on a phone judged too slow, where Use anyway lives', () => {
    render(<SettingsScreen />);
    expect(screen.getByText('Listen to answers')).toBeTruthy();
  });

  it('is named for what it is, not repeated as its own section title', () => {
    render(<SettingsScreen />);
    expect(screen.getAllByText('Listen to answers')).toHaveLength(1);
    expect(screen.getByText('Audio')).toBeTruthy();
  });

  it('is hidden on a phone without enough memory', () => {
    (hasReadAloudRam as jest.Mock).mockReturnValueOnce(false);
    render(<SettingsScreen />);
    expect(screen.queryByText('Listen to answers')).toBeNull();
  });
});
