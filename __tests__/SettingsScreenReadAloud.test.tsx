import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import SettingsScreen from '../app/(modals)/settings/index';
import { hasReadAloudRam } from '../utils/read-aloud/readAloudSupport';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  router: { dismissTo: jest.fn() },
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
}));

jest.mock('../components/GlassScreenHeader', () => {
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ title }: { title: string }) => <Text>{title}</Text>,
    useGlassScreenHeaderHeight: () => 0,
  };
});

jest.mock('../hooks/useHasUsage', () => ({
  useHasUsage: () => true,
}));
jest.mock('../hooks/useImportChat', () => ({
  useImportChat: () => jest.fn(),
}));

jest.mock('../context/VectorStoreContext', () => ({
  useVectorStore: () => ({ vectorStore: null }),
}));

jest.mock('react-native-gesture-handler', () => {
  const { Pressable, ScrollView } = require('react-native');
  return { Pressable, ScrollView };
});

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('../utils/read-aloud/readAloudSupport', () => ({
  hasReadAloudRam: jest.fn(() => true),
  isReadAloudAllowed: jest.fn(() => false),
  currentSpeedVerdict: jest.fn(() => 'too-slow'),
}));

describe('the Voice entry in Settings', () => {
  it('stays on a phone judged too slow, where Use anyway lives', () => {
    render(<SettingsScreen />);
    expect(screen.getByText('Voice')).toBeTruthy();
  });

  it('is named for what it is, not repeated as its own section title', () => {
    render(<SettingsScreen />);
    expect(screen.getAllByText('Voice')).toHaveLength(1);
    expect(screen.getByText('Audio')).toBeTruthy();
  });

  it('opens the Voice page inside the settings sheet', () => {
    render(<SettingsScreen />);
    fireEvent.press(screen.getByText('Voice'));
    expect(mockPush).toHaveBeenCalledWith('/settings/read-aloud-settings');
  });

  it('is hidden on a phone without enough memory', () => {
    (hasReadAloudRam as jest.Mock).mockReturnValueOnce(false);
    render(<SettingsScreen />);
    expect(screen.queryByText('Voice')).toBeNull();
  });
});
