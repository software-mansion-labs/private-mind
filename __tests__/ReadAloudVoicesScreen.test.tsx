import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ReadAloudVoicesScreen from '../app/(modals)/read-aloud-voices';
import { useReadAloudStore } from '../store/readAloudStore';
import { useReadAloudVoicesLanguageStore } from '../store/readAloudVoicesLanguageStore';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('react-native-gesture-handler', () => {
  const { Pressable, ScrollView } = require('react-native');
  return { Pressable, ScrollView };
});

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
}));

jest.mock('../components/GlassScreenHeader', () => ({
  __esModule: true,
  default: () => null,
  useGlassScreenHeaderHeight: () => 0,
}));

jest.mock('../hooks/useConfirm', () => ({
  useConfirm: () => ({ confirm: jest.fn(), ConfirmElement: null }),
}));

jest.mock('../store/customVoiceStore', () => ({
  useCustomVoiceStore: (select: (state: unknown) => unknown) =>
    select({ voices: [], refresh: jest.fn(), remove: jest.fn() }),
}));

jest.mock('../store/settingsStore', () => ({
  useSettingsStore: (select: (state: unknown) => unknown) =>
    select({ readAloudVoices: {}, setReadAloudVoice: jest.fn() }),
}));

jest.mock('../store/readAloudStore', () => {
  const { create } = jest.requireActual('zustand');
  const store = create(() => ({
    messageId: null,
    voice: null,
    phase: 'idle',
    downloadProgress: 0,
    toggle: jest.fn(),
    stop: jest.fn(async () => {}),
  }));
  return { useReadAloudStore: store };
});

const languageRow = (name: RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  mockPush.mockClear();
  useReadAloudVoicesLanguageStore.setState({ language: 'en' });
});

describe('the voices screen', () => {
  it('shows the chosen language as one row that opens the language screen', () => {
    render(<ReadAloudVoicesScreen />);
    fireEvent.press(languageRow(/^English/));
    expect(mockPush).toHaveBeenCalledWith('/read-aloud-language');
    expect(screen.queryByTestId('read-aloud-language-search')).toBeNull();
  });

  it('lists the voices of the language picked on the language screen', () => {
    useReadAloudVoicesLanguageStore.setState({ language: 'de' });
    render(<ReadAloudVoicesScreen />);
    expect(screen.getByText('German voices')).toBeTruthy();
  });
});
