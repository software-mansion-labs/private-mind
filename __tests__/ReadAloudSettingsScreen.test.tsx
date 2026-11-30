import React from 'react';
import { ScrollView as NativeScrollView } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import ReadAloudSettingsScreen from '../app/(modals)/settings/read-aloud-settings';
import { useReadAloudStore } from '../store/readAloudStore';
import { useReadAloudVoicesLanguageStore } from '../store/readAloudVoicesLanguageStore';
import { READ_ALOUD_PREVIEW_SLOT } from '../constants/read-aloud';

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

jest.mock('react-native-toast-message', () => ({
  __esModule: true,
  default: { show: jest.fn() },
}));

jest.mock('../components/GlassScreenHeader', () => {
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ title }: { title: string }) => (
      <Text testID="screen-title">{title}</Text>
    ),
    useGlassScreenHeaderHeight: () => 0,
  };
});

jest.mock('../components/model-hub/SwmAttributionCard', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../components/bottomSheets/SwmAttributionSheet', () => ({
  __esModule: true,
  default: () => null,
}));

const mockSheetPresent = jest.fn();
jest.mock('../components/bottomSheets/BackDismissibleSheetModal', () => {
  const MockReact = require('react') as typeof import('react');
  const { View } = require('react-native');
  return ({
    ref,
    children,
  }: {
    ref: React.Ref<unknown>;
    children: React.ReactNode;
  }) => {
    MockReact.useImperativeHandle(ref, () => ({
      present: mockSheetPresent,
      dismiss: jest.fn(),
    }));
    return <View testID="language-sheet">{children}</View>;
  };
});

jest.mock('@gorhom/bottom-sheet', () => {
  const { View } = require('react-native');
  return {
    BottomSheetModalProvider: ({ children }: { children: React.ReactNode }) =>
      children,
    BottomSheetScrollView: View,
  };
});

const mockConfirm = jest.fn();
jest.mock('../hooks/useConfirm', () => ({
  useConfirm: () => ({ confirm: mockConfirm, ConfirmElement: null }),
}));

const mockEffective = { verdict: 'unknown', engine: 'cpu', quality: 'fast' };
jest.mock('../hooks/useEffectiveReadAloud', () => ({
  useEffectiveReadAloud: () => mockEffective,
}));

jest.mock('../hooks/useReadAloudDiskUsage', () => ({
  useReadAloudDiskUsage: () => ({ bytes: 1000, refresh: jest.fn() }),
}));

jest.mock('../utils/readAloudModelFiles', () => ({
  formatReadAloudSize: () => '1 KB',
  readAloudModelPageUrl: () => 'https://example.com',
  removeReadAloudFiles: jest.fn(),
}));

const mockCustomVoices = {
  phase: 'idle',
  voices: [
    { id: 'mine', name: 'My voice', language: 'en' },
    { id: 'meine', name: 'Meine Stimme', language: 'de' },
  ],
  refresh: jest.fn(),
  remove: jest.fn(async () => {}),
};
jest.mock('../store/customVoiceStore', () => ({
  useCustomVoiceStore: (select: (state: unknown) => unknown) =>
    select(mockCustomVoices),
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

const mockSetReadAloudVoice = jest.fn();
const mockVoiceChoices: { current: Record<string, string> } = { current: {} };
jest.mock('../store/settingsStore', () => ({
  useSettingsStore: (select: (state: unknown) => unknown) =>
    select({
      readAloudSpeed: 1,
      setReadAloudSpeed: jest.fn(),
      readAloudQuality: 'fast',
      setReadAloudQuality: jest.fn(),
      readAloudEngine: 'cpu',
      setReadAloudEngine: jest.fn(),
      readAloudAuto: false,
      setReadAloudAuto: jest.fn(),
      readAloudUseAnyway: false,
      setReadAloudUseAnyway: jest.fn(),
      readAloudVoices: mockVoiceChoices.current,
      setReadAloudVoice: mockSetReadAloudVoice,
    }),
}));

const setReading = (state: Record<string, unknown>) =>
  useReadAloudStore.setState(state as never);

const stop = () => useReadAloudStore.getState().stop as jest.Mock;

const previewingNarrator = () =>
  setReading({
    messageId: READ_ALOUD_PREVIEW_SLOT,
    voice: 'en_female_narrator',
    phase: 'speaking',
  });

const readingChatAnswer = () =>
  setReading({ messageId: 7, voice: 'en_female_narrator', phase: 'speaking' });

const voiceTile = (voice: string) =>
  screen.getByTestId(`read-aloud-voice-${voice}`);

const pickLanguage = (language: string) =>
  fireEvent.press(screen.getByTestId(`read-aloud-language-${language}`));

beforeEach(() => {
  mockEffective.verdict = 'unknown';
  mockCustomVoices.phase = 'idle';
  mockCustomVoices.refresh.mockClear();
  mockCustomVoices.remove.mockClear();
  mockConfirm.mockReset();
  mockPush.mockClear();
  mockSheetPresent.mockClear();
  mockSetReadAloudVoice.mockClear();
  mockVoiceChoices.current = {};
  useReadAloudVoicesLanguageStore.setState({ language: 'en' });
  setReading({ messageId: null, voice: null, phase: 'idle' });
  stop().mockClear();
});

describe('the Voice settings screen', () => {
  it('is titled Voice', () => {
    render(<ReadAloudSettingsScreen />);
    expect(screen.getByTestId('screen-title')).toHaveTextContent('Voice');
  });

  it('shows no speed report or speed test, only settings', () => {
    render(<ReadAloudSettingsScreen />);
    expect(screen.queryByTestId('read-aloud-verdict')).toBeNull();
    expect(screen.queryByText('Test speed again')).toBeNull();
    expect(screen.getAllByText('Speed').length).toBeGreaterThan(0);
  });

  it('shows the preset voices, then your voices of the language, then Create', () => {
    render(<ReadAloudSettingsScreen />);
    const tiles = screen
      .getAllByTestId(/^read-aloud-(voice-(?!check|carousel)|create-voice)/)
      .map((tile) => tile.props.testID);
    expect(tiles).toEqual([
      'read-aloud-voice-en_female_narrator',
      'read-aloud-voice-en_female_whisper',
      'read-aloud-voice-en_male_angry',
      'read-aloud-voice-en_male_narrator_1',
      'read-aloud-voice-en_male_narrator_2',
      'read-aloud-voice-custom:mine',
      'read-aloud-create-voice',
    ]);
  });

  it('marks the default voice of the language as selected', () => {
    render(<ReadAloudSettingsScreen />);
    expect(
      voiceTile('en_female_narrator').props.accessibilityState
    ).toMatchObject({ selected: true });
    expect(voiceTile('en_male_angry').props.accessibilityState).toMatchObject({
      selected: false,
    });
  });

  it('scrolls the selected voice into view when it opens', () => {
    const scrollTo = jest.spyOn(NativeScrollView.prototype, 'scrollTo');
    mockVoiceChoices.current = { en: 'en_male_narrator_2' };
    render(<ReadAloudSettingsScreen />);
    fireEvent(screen.getByTestId('read-aloud-voice-carousel'), 'layout', {
      nativeEvent: { layout: { width: 360, height: 140, x: 0, y: 0 } },
    });
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ x: 424, animated: false });
    scrollTo.mockRestore();
  });

  it('shows only the active quality in Settings and the choices in a sheet', () => {
    render(<ReadAloudSettingsScreen />);
    expect(screen.getByRole('button', { name: /^Quality: / })).toBeTruthy();
    expect(screen.getByTestId('read-aloud-quality-balanced')).toBeTruthy();
  });

  it('shows the speed as a row that opens a list of speeds', () => {
    render(<ReadAloudSettingsScreen />);
    expect(screen.getByRole('button', { name: 'Speed: 1×' })).toBeTruthy();
    expect(screen.getByTestId('read-aloud-speed-1.5')).toBeTruthy();
    expect(screen.queryByTestId('read-aloud-speed-check')).toBeNull();
  });

  it('offers no speed above 1.5×', () => {
    render(<ReadAloudSettingsScreen />);
    expect(screen.queryByTestId('read-aloud-speed-2')).toBeNull();
  });

  it('selects a tapped voice for the language', () => {
    render(<ReadAloudSettingsScreen />);
    fireEvent.press(voiceTile('en_male_angry'));
    expect(mockSetReadAloudVoice).toHaveBeenCalledWith('en', 'en_male_angry');
  });

  it('opens voice creation from the Create tile', () => {
    render(<ReadAloudSettingsScreen />);
    fireEvent.press(screen.getByTestId('read-aloud-create-voice'));
    expect(mockPush).toHaveBeenCalledWith('/settings/read-aloud-custom-voice');
  });

  it('loads your voices when it opens', () => {
    render(<ReadAloudSettingsScreen />);
    expect(mockCustomVoices.refresh).toHaveBeenCalled();
  });

  it('deletes your voice after a long press and a confirmation', async () => {
    mockConfirm.mockResolvedValue(true);
    render(<ReadAloudSettingsScreen />);
    await act(async () => {
      fireEvent(voiceTile('custom:mine'), 'longPress');
    });
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Delete My voice?' })
    );
    expect(stop()).toHaveBeenCalled();
    expect(mockCustomVoices.remove).toHaveBeenCalledWith('mine');
  });

  it('keeps your voice when the deletion is not confirmed', async () => {
    mockConfirm.mockResolvedValue(false);
    render(<ReadAloudSettingsScreen />);
    await act(async () => {
      fireEvent(voiceTile('custom:mine'), 'longPress');
    });
    expect(mockCustomVoices.remove).not.toHaveBeenCalled();
    expect(stop()).not.toHaveBeenCalled();
  });

  it('names the current language in a row that opens the language sheet', () => {
    render(<ReadAloudSettingsScreen />);
    fireEvent.press(screen.getByRole('button', { name: 'Language: English' }));
    expect(mockSheetPresent).toHaveBeenCalledTimes(1);
  });

  it('offers languages without a search field', () => {
    render(<ReadAloudSettingsScreen />);
    expect(screen.queryByTestId('read-aloud-language-search')).toBeNull();
    expect(screen.queryByPlaceholderText(/search/i)).toBeNull();
  });

  it('shows the voices of the language picked in the sheet', () => {
    render(<ReadAloudSettingsScreen />);
    pickLanguage('de');
    expect(useReadAloudVoicesLanguageStore.getState().language).toBe('de');
    expect(voiceTile('de_female_standard')).toBeTruthy();
    expect(voiceTile('custom:meine')).toBeTruthy();
    expect(screen.queryByTestId('read-aloud-voice-en_female_narrator')).toBe(
      null
    );
    expect(
      screen.getByRole('button', { name: 'Language: German · Deutsch' })
    ).toBeTruthy();
  });

  it('stops a running preview when another language is picked', () => {
    previewingNarrator();
    render(<ReadAloudSettingsScreen />);
    pickLanguage('de');
    expect(stop()).toHaveBeenCalled();
  });

  it('keeps the preview when the same language is picked again', () => {
    previewingNarrator();
    render(<ReadAloudSettingsScreen />);
    pickLanguage('en');
    expect(stop()).not.toHaveBeenCalled();
  });

  it('leaves a chat reading alone when a language is picked', () => {
    readingChatAnswer();
    render(<ReadAloudSettingsScreen />);
    pickLanguage('de');
    expect(stop()).not.toHaveBeenCalled();
  });

  it('stops a running preview when it closes, but not a chat reading', () => {
    previewingNarrator();
    const preview = render(<ReadAloudSettingsScreen />);
    preview.unmount();
    expect(stop()).toHaveBeenCalledTimes(1);

    stop().mockClear();
    readingChatAnswer();
    const chat = render(<ReadAloudSettingsScreen />);
    chat.unmount();
    expect(stop()).not.toHaveBeenCalled();
  });

  it('can remove the voice model when nothing is running', () => {
    render(<ReadAloudSettingsScreen />);
    expect(
      screen.getByRole('button', { name: /Remove voice model/ }).props
        .accessibilityState
    ).toMatchObject({ disabled: false });
  });

  it('cannot remove the voice model while a custom voice is being created', () => {
    mockCustomVoices.phase = 'encoding';
    render(<ReadAloudSettingsScreen />);
    expect(
      screen.getByRole('button', { name: /Remove voice model/ }).props
        .accessibilityState
    ).toMatchObject({ disabled: true });
  });

  it('cannot remove the voice model while an answer is being read', () => {
    readingChatAnswer();
    render(<ReadAloudSettingsScreen />);
    expect(
      screen.getByRole('button', { name: /Remove voice model/ }).props
        .accessibilityState
    ).toMatchObject({ disabled: true });
  });

  it('offers to use it anyway only on a phone judged too slow', () => {
    const view = render(<ReadAloudSettingsScreen />);
    expect(screen.queryByText('Use on this phone anyway')).toBeNull();
    mockEffective.verdict = 'too-slow';
    view.rerender(<ReadAloudSettingsScreen />);
    expect(screen.getByText('Use on this phone anyway')).toBeTruthy();
  });
});
