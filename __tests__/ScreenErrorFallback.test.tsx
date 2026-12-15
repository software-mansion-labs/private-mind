import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Try } from 'expo-router/build/views/Try';
import ScreenErrorFallback from '../components/ScreenErrorFallback';
import { readErrorReports } from '../utils/errorReports';
import {
  SCREEN_ERROR_RETRY_LABEL,
  SCREEN_ERROR_TITLE,
} from '../constants/copy/error-report';
import { writtenFiles, existingFiles } from '../__mocks__/expo-file-system';

jest.mock('expo-router/build/views/Splash', () => ({
  hideAsync: jest.fn(),
}));
jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

let shouldThrow = true;

const BrokenScreen = () => {
  if (shouldThrow) throw new Error('render failed in chat screen');
  return <Text>chat screen</Text>;
};

const renderScreen = () =>
  render(
    <Try catch={ScreenErrorFallback}>
      <BrokenScreen />
    </Try>
  );

beforeEach(() => {
  shouldThrow = true;
  writtenFiles.clear();
  existingFiles.clear();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the screen error boundary', () => {
  it('renders the fallback instead of the broken screen', () => {
    renderScreen();

    expect(screen.getByTestId('screen-error-fallback')).toBeTruthy();
    expect(screen.getByText(SCREEN_ERROR_TITLE)).toBeTruthy();
    expect(screen.queryByText('chat screen')).toBeNull();
  });

  it('saves a non-fatal screen report of the error', () => {
    renderScreen();

    expect(readErrorReports()).toEqual([
      expect.objectContaining({
        source: 'screen-boundary',
        fatal: false,
        message: 'render failed in chat screen',
      }),
    ]);
  });

  it('shows the screen again after Try again once it renders', () => {
    renderScreen();
    shouldThrow = false;

    fireEvent.press(screen.getByText(SCREEN_ERROR_RETRY_LABEL));

    expect(screen.getByText('chat screen')).toBeTruthy();
    expect(readErrorReports()).toHaveLength(1);
  });
});

describe('the main screens', () => {
  it.each([
    '../app/(drawer)/index.tsx',
    '../app/(drawer)/chat/[id].tsx',
    '../app/(modals)/settings/index.tsx',
    '../app/(modals)/model-hub/index.tsx',
  ])('%s exports the screen error boundary', (route) => {
    const source = jest
      .requireActual<typeof import('fs')>('fs')
      .readFileSync(require.resolve(route), 'utf8');
    expect(source).toMatch(
      /export \{ default as ErrorBoundary \} from '[./]+components\/ScreenErrorFallback';/
    );
  });
});
