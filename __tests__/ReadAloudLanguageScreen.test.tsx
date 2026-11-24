import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ReadAloudLanguageScreen from '../app/(modals)/read-aloud-language';
import { useReadAloudVoicesLanguageStore } from '../store/readAloudVoicesLanguageStore';
import { useReadAloudStore } from '../store/readAloudStore';
import { READ_ALOUD_PREVIEW_SLOT } from '../constants/read-aloud';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('react-native-gesture-handler', () => {
  const { Pressable, ScrollView } = require('react-native');
  return { Pressable, ScrollView };
});

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, push: jest.fn() }),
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

const setStore = (state: Record<string, unknown>) =>
  useReadAloudStore.setState(state as never);

const languageRow = (name: RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  mockBack.mockClear();
  useReadAloudVoicesLanguageStore.setState({ language: 'en' });
  setStore({ messageId: null, voice: null, phase: 'idle' });
  (useReadAloudStore.getState().stop as jest.Mock).mockClear();
});

describe('the language screen', () => {
  it('lists only languages under a search field, the current one selected', () => {
    render(<ReadAloudLanguageScreen />);
    expect(screen.getByTestId('read-aloud-language-search')).toBeTruthy();
    expect(languageRow(/^English/).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(languageRow(/German/).props.accessibilityState).toMatchObject({
      selected: false,
    });
  });

  it('stores the picked language and goes back to the voices', () => {
    render(<ReadAloudLanguageScreen />);
    fireEvent.press(languageRow(/German/));
    expect(useReadAloudVoicesLanguageStore.getState().language).toBe('de');
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('stops a running preview when another language is picked', () => {
    setStore({
      messageId: READ_ALOUD_PREVIEW_SLOT,
      voice: 'en_female_narrator',
      phase: 'speaking',
    });
    render(<ReadAloudLanguageScreen />);
    fireEvent.press(languageRow(/German/));
    expect(useReadAloudStore.getState().stop).toHaveBeenCalled();
  });

  it('leaves a chat reading alone when a language is picked', () => {
    setStore({ messageId: 7, voice: 'en_female_narrator', phase: 'speaking' });
    render(<ReadAloudLanguageScreen />);
    fireEvent.press(languageRow(/German/));
    expect(useReadAloudStore.getState().stop).not.toHaveBeenCalled();
  });

  it('shows plain text, not a pressable row, when no language matches', () => {
    render(<ReadAloudLanguageScreen />);
    fireEvent.changeText(
      screen.getByTestId('read-aloud-language-search'),
      'zzzz'
    );
    expect(screen.getByTestId('read-aloud-no-language')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /No language found/ })
    ).toBeNull();
  });
});
