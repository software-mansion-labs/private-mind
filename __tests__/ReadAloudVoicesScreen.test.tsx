import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ReadAloudVoicesScreen from '../app/(modals)/read-aloud-voices';
import { useReadAloudStore } from '../store/readAloudStore';
import { READ_ALOUD_PREVIEW_SLOT } from '../constants/read-aloud';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('react-native-gesture-handler', () => {
  const { Pressable, ScrollView } = require('react-native');
  return { Pressable, ScrollView };
});

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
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
  setStore({ messageId: null, voice: null, phase: 'idle' });
  (useReadAloudStore.getState().stop as jest.Mock).mockClear();
});

describe('the voices screen language picker', () => {
  it('exposes whether the language list is expanded', () => {
    render(<ReadAloudVoicesScreen />);
    const headerRow = () =>
      screen.getAllByRole('button', { name: /^English/ })[0]!;
    expect(headerRow().props.accessibilityState).toMatchObject({
      expanded: false,
    });
    fireEvent.press(headerRow());
    expect(headerRow().props.accessibilityState).toMatchObject({
      expanded: true,
    });
  });

  it('marks the current language as selected and the others as not', () => {
    render(<ReadAloudVoicesScreen />);
    fireEvent.press(languageRow(/^English/));
    const english = screen.getAllByRole('button', { name: /English/ });
    expect(
      english.some((row) => row.props.accessibilityState.selected === true)
    ).toBe(true);
    expect(languageRow(/German/).props.accessibilityState).toMatchObject({
      selected: false,
    });
  });

  it('stops a running preview when another language is picked', () => {
    setStore({
      messageId: READ_ALOUD_PREVIEW_SLOT,
      voice: 'en_female_narrator',
      phase: 'speaking',
    });
    render(<ReadAloudVoicesScreen />);
    fireEvent.press(languageRow(/^English/));
    fireEvent.press(languageRow(/German/));
    expect(useReadAloudStore.getState().stop).toHaveBeenCalled();
  });

  it('leaves a chat reading alone when a language is picked', () => {
    setStore({ messageId: 7, voice: 'en_female_narrator', phase: 'speaking' });
    render(<ReadAloudVoicesScreen />);
    fireEvent.press(languageRow(/^English/));
    fireEvent.press(languageRow(/German/));
    expect(useReadAloudStore.getState().stop).not.toHaveBeenCalled();
  });

  it('shows plain text, not a pressable row, when no language matches', () => {
    render(<ReadAloudVoicesScreen />);
    fireEvent.press(languageRow(/^English/));
    fireEvent.changeText(
      screen.getByTestId('read-aloud-language-search'),
      'zzzz'
    );
    const empty = screen.getByTestId('read-aloud-no-language');
    expect(empty).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /No language found/ })
    ).toBeNull();
  });
});
