import React from 'react';
import { Alert, type AlertButton } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { getLocales } from 'expo-localization';
import DictationLanguageScreen from '../app/(modals)/settings/dictation-language';
import { useSettingsStore } from '../store/settingsStore';
import { useSTTStore } from '../store/sttStore';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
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

jest.mock('../utils/Feedback', () => ({
  Feedback: {
    toggleOn: jest.fn(),
    toggleOff: jest.fn(),
    destructive: jest.fn(),
  },
}));

const refreshOnDisk = jest.fn(async () => ({
  english: true,
  multilingual: false,
}));
const fetchFiles = jest.fn(async () => true);
const cancelFetchFiles = jest.fn(async () => undefined);
const deleteModelFiles = jest.fn(async () => undefined);
const releaseModelOtherThan = jest.fn();

const pressAlertButton = (buttonText: string) =>
  jest
    .spyOn(Alert, 'alert')
    .mockImplementation(
      (_title: string, _message?: string, buttons?: AlertButton[]) => {
        buttons
          ?.find((button) => button.text?.startsWith(buttonText))
          ?.onPress?.();
      }
    );

beforeEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
  (getLocales as jest.Mock).mockReturnValue([{ languageCode: 'pl' }]);
  useSettingsStore.setState({ dictationLanguage: 'en' });
  useSTTStore.setState({
    module: null,
    moduleKind: null,
    fetchingKind: null,
    filesProgress: 0,
    onDisk: { english: true, multilingual: false },
    refreshOnDisk,
    fetchFiles,
    cancelFetchFiles,
    deleteModelFiles,
    releaseModelOtherThan,
  });
});

describe('the dictation language page', () => {
  it('offers the phone language, naming what it resolves to', () => {
    render(<DictationLanguageScreen />);

    expect(screen.getByTestId('dictation-language-phone')).toHaveTextContent(
      'Phone languagePolish'
    );
    expect(screen.getByTestId('dictation-language-en-check')).toBeTruthy();
  });

  it('marks only the chosen language as checked for screen readers', () => {
    render(<DictationLanguageScreen />);

    expect(
      screen.getByTestId('dictation-language-en').props.accessibilityState
    ).toEqual({ checked: true });
    expect(
      screen.getByTestId('dictation-language-de').props.accessibilityState
    ).toEqual({ checked: false });
  });

  it('downloads the multilingual model once the user agrees to pick German', async () => {
    pressAlertButton('Download');
    render(<DictationLanguageScreen />);

    await act(async () => {
      fireEvent.press(screen.getByTestId('dictation-language-de'));
    });

    expect(useSettingsStore.getState().dictationLanguage).toBe('de');
    expect(fetchFiles).toHaveBeenCalledWith('multilingual');
  });

  it('narrows the list to the languages matching the search', () => {
    render(<DictationLanguageScreen />);

    fireEvent.changeText(
      screen.getByTestId('dictation-language-search'),
      'pol'
    );

    expect(screen.getByTestId('dictation-language-pl')).toBeTruthy();
    expect(screen.queryByTestId('dictation-language-de')).toBeNull();
  });

  it('offers to remove only the speech models that are on the phone', async () => {
    render(<DictationLanguageScreen />);

    await waitFor(() => expect(refreshOnDisk).toHaveBeenCalled());
    expect(screen.getByTestId('dictation-remove-english')).toHaveTextContent(
      /^Remove English speech model\d+ MB$/
    );
    expect(screen.queryByTestId('dictation-remove-multilingual')).toBeNull();
  });

  it('shows no storage section when no speech model is on the phone', () => {
    useSTTStore.setState({ onDisk: { english: false, multilingual: false } });
    render(<DictationLanguageScreen />);

    expect(screen.queryByText('Storage')).toBeNull();
  });

  it('removes a model only after the user confirms', async () => {
    pressAlertButton('Remove');
    render(<DictationLanguageScreen />);

    await act(async () => {
      fireEvent.press(screen.getByTestId('dictation-remove-english'));
    });

    expect(deleteModelFiles).toHaveBeenCalledWith('english');
  });

  it('keeps the model when the removal is cancelled', async () => {
    pressAlertButton('Cancel');
    render(<DictationLanguageScreen />);

    await act(async () => {
      fireEvent.press(screen.getByTestId('dictation-remove-english'));
    });

    expect(deleteModelFiles).not.toHaveBeenCalled();
  });

  it('hides the removal of a model that is still downloading', () => {
    useSTTStore.setState({
      onDisk: { english: true, multilingual: true },
      fetchingKind: 'multilingual',
    });
    render(<DictationLanguageScreen />);

    expect(screen.queryByTestId('dictation-remove-multilingual')).toBeNull();
  });
});
