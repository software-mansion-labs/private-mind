import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import SettingsRowGroup from '../components/settings/SettingsRowGroup';
import SettingsScreen from '../app/(modals)/settings/index';
import { useSettingsStore } from '../store/settingsStore';
import { useReadAloudVoicesLanguageStore } from '../store/readAloudVoicesLanguageStore';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockImportChat = jest.fn();
let mockDevTools = false;

jest.mock('expo-router', () => ({
  router: { dismissTo: jest.fn() },
  useRouter: () => ({ push: mockPush, back: mockBack }),
}));
jest.mock('../constants/dev-tools', () => ({
  get DEV_TOOLS() {
    return mockDevTools;
  },
}));
jest.mock('../components/GlassScreenHeader', () => {
  const { Pressable, Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ title, onBack }: { title: string; onBack: () => void }) => (
      <Pressable onPress={onBack} testID="header-close">
        <Text>{title}</Text>
      </Pressable>
    ),
    useGlassScreenHeaderHeight: () => 0,
  };
});
jest.mock('../hooks/useImportChat', () => ({
  useImportChat: () => mockImportChat,
}));
jest.mock('../context/VectorStoreContext', () => ({
  useVectorStore: () => ({ vectorStore: null }),
}));
jest.mock('../utils/Feedback', () => ({
  Feedback: {
    toggleOn: jest.fn(),
    toggleOff: jest.fn(),
    destructive: jest.fn(),
  },
}));
jest.mock('../utils/read-aloud/readAloudSupport', () => ({
  hasReadAloudRam: () => true,
}));
jest.mock('react-native-gesture-handler', () => {
  const { Pressable, ScrollView } = require('react-native');
  return { Pressable, ScrollView };
});

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));
beforeEach(() => {
  jest.clearAllMocks();
  mockDevTools = false;
  useSettingsStore.setState({
    conversationMemory: 'auto',
    themePreference: 'system',
    showPerformanceMetrics: false,
  });
});

describe('the settings screen', () => {
  it('groups every setting under General, Chat, Data and About', () => {
    render(<SettingsScreen />);
    for (const title of ['General', 'Chat', 'Data', 'About']) {
      expect(screen.getByText(title)).toBeTruthy();
    }
    for (const label of [
      'Custom instructions',
      'Context size',
      'Response speed stats',
      'Haptic feedback',
      'Import chat',
      'Delete all chats',
      'App info',
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it('shows the current context size on the row and opens its page from it', () => {
    useSettingsStore.setState({ conversationMemory: 'low' });
    render(<SettingsScreen />);
    expect(screen.getByTestId('settings-context-size-value')).toHaveTextContent(
      'Low'
    );
    fireEvent.press(screen.getByTestId('settings-context-size'));
    expect(mockPush).toHaveBeenCalledWith('/settings/context-size');
  });

  it('names the chosen voice language on the Voice row', () => {
    useReadAloudVoicesLanguageStore.setState({ language: 'de' });
    render(<SettingsScreen />);
    expect(
      screen.getByTestId('settings-voice-language-value')
    ).toHaveTextContent('Deutsch');
  });

  it('keeps the response speed stats switch working', () => {
    render(<SettingsScreen />);
    fireEvent(
      screen.getByTestId('settings-speed-stats-switch'),
      'valueChange',
      true
    );
    expect(useSettingsStore.getState().showPerformanceMetrics).toBe(true);
  });

  it('picks the theme from its light, dark and system previews', () => {
    render(<SettingsScreen />);
    expect(
      screen.getByTestId('settings-theme-system').props.accessibilityState
        .checked
    ).toBe(true);
    fireEvent.press(screen.getByTestId('settings-theme-dark'));
    expect(useSettingsStore.getState().themePreference).toBe('dark');
    expect(
      screen.getByTestId('settings-theme-dark').props.accessibilityState.checked
    ).toBe(true);
  });

  it('tells whether custom instructions are set', () => {
    useSettingsStore.setState({ customSystemPrompt: '' });
    const view = render(<SettingsScreen />);
    expect(
      screen.getByTestId('settings-custom-instructions-value')
    ).toHaveTextContent('Off');
    useSettingsStore.setState({ customSystemPrompt: 'Be brief.' });
    view.rerender(<SettingsScreen />);
    expect(
      screen.getByTestId('settings-custom-instructions-value')
    ).toHaveTextContent('On');
  });

  it('opens custom instructions and app info', () => {
    render(<SettingsScreen />);
    fireEvent.press(screen.getByText('Custom instructions'));
    expect(mockPush).toHaveBeenCalledWith('/settings/custom-system-prompt');
    fireEvent.press(screen.getByText('App info'));
    expect(mockPush).toHaveBeenCalledWith('/settings/app-info');
  });

  it('closes the sheet from its header', () => {
    render(<SettingsScreen />);

    fireEvent.press(screen.getByTestId('header-close'));

    expect(mockBack).toHaveBeenCalled();
  });

  it('imports a chat from its row', () => {
    render(<SettingsScreen />);
    fireEvent.press(screen.getByText('Import chat'));
    expect(mockImportChat).toHaveBeenCalledTimes(1);
  });

  it('puts the destructive action last in its group', () => {
    render(<SettingsScreen />);
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.props.accessibilityLabel);
    expect(labels.indexOf('Delete all chats')).toBeGreaterThan(
      labels.indexOf('Import chat')
    );
  });

  it('places Share my Private Mind in Help us grow, ahead of About', () => {
    render(<SettingsScreen />);
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.props.accessibilityLabel);
    expect(screen.getByText('Help us grow')).toBeTruthy();
    expect(labels.indexOf('Share my Private Mind')).toBeGreaterThanOrEqual(0);
    expect(labels.indexOf('Share my Private Mind')).toBeLessThan(
      labels.indexOf('App info')
    );
  });

  it('opens the share card from its row', () => {
    render(<SettingsScreen />);
    fireEvent.press(screen.getByText('Share my Private Mind'));
    expect(mockPush).toHaveBeenCalledWith('/settings/my-private-mind');
  });

  it('shows no note about when a context size change applies', () => {
    render(<SettingsScreen />);
    expect(screen.queryByText(/next message/i)).toBeNull();
  });

  it('places Rate the app in Help us grow, ahead of About', () => {
    render(<SettingsScreen />);
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.props.accessibilityLabel);
    expect(screen.getByText('Help us grow')).toBeTruthy();
    expect(labels.indexOf('Rate the app')).toBeGreaterThanOrEqual(0);
    expect(labels.indexOf('Rate the app')).toBeLessThan(
      labels.indexOf('App info')
    );
  });

  it('places Share the app in Help us grow, ahead of About', () => {
    render(<SettingsScreen />);
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.props.accessibilityLabel);
    expect(screen.getByText('Help us grow')).toBeTruthy();
    expect(labels.indexOf('Share the app')).toBeGreaterThanOrEqual(0);
    expect(labels.indexOf('Share the app')).toBeLessThan(
      labels.indexOf('App info')
    );
  });

  it('places Send feedback in Help us grow, ahead of About', () => {
    render(<SettingsScreen />);
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.props.accessibilityLabel);
    expect(screen.getByText('Help us grow')).toBeTruthy();
    expect(labels.indexOf('Send feedback')).toBeGreaterThanOrEqual(0);
    expect(labels.indexOf('Send feedback')).toBeLessThan(
      labels.indexOf('App info')
    );
  });

  it('draws every setting group as one grouped surface', () => {
    const view = render(<SettingsScreen />);
    const groups = view.UNSAFE_getAllByType(SettingsRowGroup);
    expect(groups).toHaveLength(6);
  });

  it('shows no dev benchmark without dev tools', () => {
    render(<SettingsScreen />);
    expect(screen.queryByText('Dev benchmark')).toBeNull();
  });

  it('opens the dev benchmark from a developer group in a dev tools build', () => {
    mockDevTools = true;
    const view = render(<SettingsScreen />);
    expect(view.UNSAFE_getAllByType(SettingsRowGroup)).toHaveLength(7);
    fireEvent.press(screen.getByText('Dev benchmark'));
    expect(mockPush).toHaveBeenCalledWith('/dev-benchmark');
  });
});
