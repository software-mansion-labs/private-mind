import React from 'react';
import { render, screen } from '@testing-library/react-native';
import ReadAloudSettingsScreen from '../app/(modals)/read-aloud-settings';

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

jest.mock('../components/model-hub/SwmAttributionCard', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../components/bottomSheets/SwmAttributionSheet', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../hooks/useConfirm', () => ({
  useConfirm: () => ({ confirm: jest.fn(), ConfirmElement: null }),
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

const mockVoicePhase = { current: 'idle' };
jest.mock('../store/customVoiceStore', () => ({
  useCustomVoiceStore: (select: (state: unknown) => unknown) =>
    select({ phase: mockVoicePhase.current }),
}));

const mockReadingPhase = { current: 'idle' };
jest.mock('../store/readAloudStore', () => ({
  useReadAloudStore: Object.assign(
    (select: (state: unknown) => unknown) =>
      select({ phase: mockReadingPhase.current }),
    { getState: () => ({ stop: jest.fn() }) }
  ),
}));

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
      forgetReadAloudSpeed: jest.fn(),
      clearReadAloudFailedEngines: jest.fn(),
    }),
}));

beforeEach(() => {
  mockEffective.verdict = 'unknown';
  mockVoicePhase.current = 'idle';
  mockReadingPhase.current = 'idle';
});

describe('the Listen to answers settings screen', () => {
  it('shows no speed report or speed test, only settings', () => {
    render(<ReadAloudSettingsScreen />);
    expect(screen.queryByTestId('read-aloud-verdict')).toBeNull();
    expect(screen.queryByText('Test speed again')).toBeNull();
    expect(screen.getByText('Speed')).toBeTruthy();
  });

  it('does not repeat a section title in its only row', () => {
    render(<ReadAloudSettingsScreen />);
    expect(screen.getByText('Choose a voice')).toBeTruthy();
    expect(screen.getByText('Voice')).toBeTruthy();
  });

  it('can remove the voice model when nothing is running', () => {
    render(<ReadAloudSettingsScreen />);
    expect(
      screen.getByRole('button', { name: /Remove voice model/ }).props
        .accessibilityState
    ).toMatchObject({ disabled: false });
  });

  it('cannot remove the voice model while a custom voice is being created', () => {
    mockVoicePhase.current = 'encoding';
    render(<ReadAloudSettingsScreen />);
    expect(
      screen.getByRole('button', { name: /Remove voice model/ }).props
        .accessibilityState
    ).toMatchObject({ disabled: true });
  });

  it('cannot remove the voice model while an answer is being read', () => {
    mockReadingPhase.current = 'speaking';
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
