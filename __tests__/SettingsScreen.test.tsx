import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import SettingsRowGroup from '../components/settings/SettingsRowGroup';
import SettingsScreen from '../app/(modals)/settings/index';
import { useSettingsStore } from '../store/settingsStore';
import { useReadAloudVoicesLanguageStore } from '../store/readAloudVoicesLanguageStore';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import { existingFiles, writtenFiles } from '../__mocks__/expo-file-system';
import ScreenErrorFallback from '../components/ScreenErrorFallback';
import { ErrorBoundary } from '../app/(modals)/settings/index';
import { buildErrorReport } from '../utils/errorReports';
import {
  COPY_ERROR_REPORT_ROW_LABEL,
  ERROR_REPORT_COPIED_TOAST,
} from '../constants/copy/error-report';
import { ERROR_REPORTS_FILE_NAME } from '../constants/error-report';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockImportChat = jest.fn();

jest.mock('expo-router', () => ({
  router: { dismissTo: jest.fn() },
  useRouter: () => ({ push: mockPush, back: mockBack }),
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
let mockHasUsage = true;
jest.mock('../hooks/useHasUsage', () => ({
  useHasUsage: () => mockHasUsage,
}));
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

  it('shows whether tools are on and opens the tools page from the row', () => {
    useSettingsStore.setState({ toolCallingEnabled: true });
    render(<SettingsScreen />);
    expect(screen.getByTestId('settings-tools-value')).toHaveTextContent('On');
    expect(screen.queryByTestId('settings-tools-switch')).toBeNull();
    fireEvent.press(screen.getByTestId('settings-tools'));
    expect(mockPush).toHaveBeenCalledWith('/settings/tools');
  });

  it('says Off on the tools row while tools are off', () => {
    useSettingsStore.setState({ toolCallingEnabled: false });
    render(<SettingsScreen />);
    expect(screen.getByTestId('settings-tools-value')).toHaveTextContent('Off');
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

  it('greys out Share my Private Mind until the first answer is counted', () => {
    mockHasUsage = false;
    render(<SettingsScreen />);
    const row = screen.getByLabelText('Share my Private Mind');
    expect(row.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true })
    );
    fireEvent.press(row);
    expect(mockPush).not.toHaveBeenCalledWith('/settings/my-private-mind');
    mockHasUsage = true;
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
});

describe('the Copy error report row', () => {
  const REPORTS_URI = `file:///documents/${ERROR_REPORTS_FILE_NAME}`;

  const saveReport = (message: string) => {
    const report = buildErrorReport(
      new Error(message),
      { source: 'global-handler', fatal: true },
      {
        route: '(drawer)/chat/[id]',
        modelName: 'Qwen 3 1.7B',
        appVersion: '1.4.3',
        buildNumber: '186',
        platform: 'android',
        osVersion: '36',
      },
      new Date('2026-12-08T10:00:00.000Z')
    );
    writtenFiles.set(REPORTS_URI, JSON.stringify([report]));
    existingFiles.add(REPORTS_URI);
  };

  afterEach(() => {
    writtenFiles.clear();
    existingFiles.clear();
  });

  it('is hidden while no error report is saved', () => {
    render(<SettingsScreen />);
    expect(screen.queryByText(COPY_ERROR_REPORT_ROW_LABEL)).toBeNull();
    expect(screen.queryByTestId('settings-copy-error-report')).toBeNull();
  });

  it('shows in Help us grow, ahead of About, once a report is saved', () => {
    saveReport('render failed');
    render(<SettingsScreen />);
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.props.accessibilityLabel);
    expect(labels.indexOf(COPY_ERROR_REPORT_ROW_LABEL)).toBeGreaterThan(
      labels.indexOf('Send feedback')
    );
    expect(labels.indexOf(COPY_ERROR_REPORT_ROW_LABEL)).toBeLessThan(
      labels.indexOf('App info')
    );
  });

  it('copies the saved report as plain text and confirms with a toast', async () => {
    saveReport('render failed');
    render(<SettingsScreen />);

    fireEvent.press(screen.getByTestId('settings-copy-error-report'));

    await waitFor(() =>
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ text1: ERROR_REPORT_COPIED_TOAST })
      )
    );
    const copied = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0];
    expect(copied).toContain('Error: render failed');
    expect(copied).toContain('Screen: (drawer)/chat/[id]');
    expect(copied).toContain('Model: Qwen 3 1.7B');
  });

  it('keeps the screen behind the screen error boundary', () => {
    expect(ErrorBoundary).toBe(ScreenErrorFallback);
  });
});
