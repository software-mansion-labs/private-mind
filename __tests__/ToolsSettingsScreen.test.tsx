import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ToolsSettingsScreen from '../app/(modals)/settings/tools';
import { useSettingsStore } from '../store/settingsStore';
import {
  TOOLS_SETTINGS_ASKS_FIRST_NOTE,
  TOOLS_SETTINGS_TITLE,
} from '../constants/copy/tools-settings';

const mockBack = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack }),
}));
jest.mock('../components/GlassScreenHeader', () => {
  const { Pressable, Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ title, onBack }: { title: string; onBack: () => void }) => (
      <Pressable onPress={onBack} testID="header-back">
        <Text>{title}</Text>
      </Pressable>
    ),
    useGlassScreenHeaderHeight: () => 0,
  };
});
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

const ORIGINAL_OS = Platform.OS;

const setPlatform = (os: string) => {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
};

const groupSwitch = (id: string) =>
  screen.getByTestId(`tool-group-${id}-switch`);

beforeEach(() => {
  setPlatform('android');
  useSettingsStore.setState({
    toolCallingEnabled: true,
    disabledToolGroups: [],
  });
});

afterEach(() => setPlatform(ORIGINAL_OS));

describe('the tools settings screen', () => {
  it('is titled as experimental and says actions ask first', () => {
    render(<ToolsSettingsScreen />);
    expect(screen.getByText(TOOLS_SETTINGS_TITLE)).toBeTruthy();
    expect(screen.getByText(TOOLS_SETTINGS_ASKS_FIRST_NOTE)).toBeTruthy();
  });

  it('turns tools off and on from the master switch', () => {
    render(<ToolsSettingsScreen />);
    fireEvent.press(screen.getByTestId('settings-tools-switch'));
    expect(useSettingsStore.getState().toolCallingEnabled).toBe(false);
    fireEvent.press(screen.getByTestId('settings-tools-switch'));
    expect(useSettingsStore.getState().toolCallingEnabled).toBe(true);
  });

  it('switches a single group off', () => {
    render(<ToolsSettingsScreen />);
    fireEvent.press(groupSwitch('web'));
    expect(useSettingsStore.getState().disabledToolGroups).toEqual(['web']);
    expect(groupSwitch('web')).not.toBeChecked();
  });

  it('greys out the groups while tools are off', () => {
    useSettingsStore.setState({ toolCallingEnabled: false });
    render(<ToolsSettingsScreen />);
    expect(groupSwitch('calendar')).toBeDisabled();
    fireEvent.press(groupSwitch('calendar'));
    expect(useSettingsStore.getState().disabledToolGroups).toEqual([]);
  });

  it('lets the groups change once tools are on', () => {
    render(<ToolsSettingsScreen />);
    expect(groupSwitch('calendar')).toBeEnabled();
  });

  it('shows timers, reminders, the flashlight and apps on Android', () => {
    render(<ToolsSettingsScreen />);
    expect(screen.getByText('Timers, reminders and flashlight')).toBeTruthy();
    expect(screen.getByText('Links, maps, apps and copying')).toBeTruthy();
  });

  it('hides the Android-only group on iOS', () => {
    setPlatform('ios');
    render(<ToolsSettingsScreen />);
    expect(
      screen.queryByTestId('tool-group-clock-flashlight-switch')
    ).toBeNull();
    expect(screen.queryByText('Timers, reminders and flashlight')).toBeNull();
    expect(screen.getByText('Links, maps and copying')).toBeTruthy();
    expect(groupSwitch('music')).toBeTruthy();
  });

  it('goes back from the header', () => {
    render(<ToolsSettingsScreen />);
    fireEvent.press(screen.getByTestId('header-back'));
    expect(mockBack).toHaveBeenCalled();
  });
});
