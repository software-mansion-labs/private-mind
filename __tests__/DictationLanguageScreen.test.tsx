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
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, push: mockPush }),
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

const mockPresent = jest.fn();
const mockDismiss = jest.fn();
jest.mock('../components/bottomSheets/BackDismissibleSheetModal', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: ReactMock.forwardRef(
      (
        { children }: { children: React.ReactNode },
        ref: React.Ref<{ present: () => void; dismiss: () => void }>
      ) => {
        ReactMock.useImperativeHandle(ref, () => ({
          present: mockPresent,
          dismiss: mockDismiss,
        }));
        return <View>{children}</View>;
      }
    ),
  };
});

jest.mock('@gorhom/bottom-sheet', () => {
  const { TextInput, View } = require('react-native');
  return {
    BottomSheetModalProvider: ({ children }: { children: React.ReactNode }) =>
      children,
    BottomSheetTextInput: TextInput,
    BottomSheetFlatList: ({
      data,
      renderItem,
      keyExtractor,
      ListEmptyComponent,
    }: {
      data: unknown[];
      renderItem: (info: { item: unknown }) => React.ReactNode;
      keyExtractor: (item: unknown) => string;
      ListEmptyComponent?: React.ReactNode;
    }) => (
      <View>
        {data.length === 0
          ? ListEmptyComponent
          : data.map((item) => (
              <View key={keyExtractor(item)}>{renderItem({ item })}</View>
            ))}
      </View>
    ),
  };
});

jest.mock('react-native-toast-message', () => ({
  __esModule: true,
  default: { show: jest.fn() },
}));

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
    .mockImplementation((_title, _message, buttons?: AlertButton[]) => {
      buttons
        ?.find((button) => button.text?.startsWith(buttonText))
        ?.onPress?.();
    });

beforeEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
  (getLocales as jest.Mock).mockReturnValue([{ languageCode: 'pl' }]);
  useSettingsStore.setState({ dictationLanguage: 'phone' });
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

describe('the dictation page', () => {
  it('credits the speech model and opens its details', () => {
    render(<DictationLanguageScreen />);

    expect(screen.getByText('Original model by OpenAI')).toBeTruthy();
    fireEvent.press(screen.getByText('Original model by OpenAI'));

    expect(mockPush).toHaveBeenCalledWith('/settings/dictation-attribution');
  });

  it('names the phone language on the Language row by default', () => {
    render(<DictationLanguageScreen />);

    expect(screen.getByTestId('dictation-language-value')).toHaveTextContent(
      'Polish'
    );
  });

  it('opens the language sheet from the Language row', () => {
    render(<DictationLanguageScreen />);

    fireEvent.press(screen.getByTestId('dictation-language-row'));

    expect(mockPresent).toHaveBeenCalled();
  });

  it('lists the phone language first, by its name, and checks it by default', () => {
    render(<DictationLanguageScreen />);

    expect(screen.getByTestId('dictation-language-phone')).toHaveTextContent(
      'PolishPhone language'
    );
    expect(screen.getByTestId('dictation-language-phone-check')).toBeTruthy();
    expect(
      screen.getByTestId('dictation-language-de').props.accessibilityState
    ).toMatchObject({ checked: false });
  });

  it('has no Languages header above the list', () => {
    render(<DictationLanguageScreen />);

    expect(screen.queryByText('Languages')).toBeNull();
  });

  it('downloads the multilingual model once the user agrees to pick German, and closes the sheet', async () => {
    pressAlertButton('Download');
    render(<DictationLanguageScreen />);

    await act(async () => {
      fireEvent.press(screen.getByTestId('dictation-language-de'));
    });

    expect(mockDismiss).toHaveBeenCalled();
    expect(useSettingsStore.getState().dictationLanguage).toBe('de');
    expect(fetchFiles).toHaveBeenCalledWith('multilingual');
  });

  it('lists the phone language once, as the phone entry', () => {
    render(<DictationLanguageScreen />);

    expect(screen.queryByTestId('dictation-language-pl')).toBeNull();
    expect(screen.getAllByText('Polish')).toHaveLength(2);
  });

  it('checks the phone entry when its language was picked by name before', () => {
    useSettingsStore.setState({ dictationLanguage: 'pl' });
    render(<DictationLanguageScreen />);

    expect(screen.getByTestId('dictation-language-phone-check')).toBeTruthy();
  });

  it('keeps the phone entry first when the search matches its language', () => {
    render(<DictationLanguageScreen />);

    fireEvent.changeText(
      screen.getByTestId('dictation-language-search'),
      'pol'
    );

    expect(screen.getByTestId('dictation-language-phone')).toBeTruthy();
    expect(screen.queryByTestId('dictation-language-pl')).toBeNull();
  });

  it('narrows the list to the matching languages and hides the phone entry when it does not match', () => {
    render(<DictationLanguageScreen />);

    fireEvent.changeText(
      screen.getByTestId('dictation-language-search'),
      'ger'
    );

    expect(screen.getByTestId('dictation-language-de')).toBeTruthy();
    expect(screen.queryByTestId('dictation-language-phone')).toBeNull();
  });

  it('shows the size of the speech models on the phone in Storage', async () => {
    render(<DictationLanguageScreen />);

    await waitFor(() => expect(refreshOnDisk).toHaveBeenCalled());
    expect(
      screen.getByTestId('dictation-remove-speech-model')
    ).toHaveTextContent(/^Remove speech model\d+ MB$/);
  });

  it('counts the voice detector the two models share once in Storage', () => {
    useSTTStore.setState({ onDisk: { english: true, multilingual: true } });
    render(<DictationLanguageScreen />);

    expect(
      screen.getByTestId('dictation-remove-speech-model')
    ).toHaveTextContent('Remove speech model229 MB');
  });

  it('greys out the removal when no speech model is on the phone', () => {
    useSTTStore.setState({ onDisk: { english: false, multilingual: false } });
    render(<DictationLanguageScreen />);

    const row = screen.getByTestId('dictation-remove-speech-model');
    expect(row).toHaveTextContent('Remove speech modelNot downloaded');
    expect(row.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('removes every downloaded speech model only after the user confirms', async () => {
    useSTTStore.setState({ onDisk: { english: true, multilingual: true } });
    pressAlertButton('Remove');
    render(<DictationLanguageScreen />);

    await act(async () => {
      fireEvent.press(screen.getByTestId('dictation-remove-speech-model'));
    });

    expect(deleteModelFiles).toHaveBeenCalledWith('english');
    expect(deleteModelFiles).toHaveBeenCalledWith('multilingual');
  });

  it('keeps the models when the removal is cancelled', async () => {
    pressAlertButton('Cancel');
    render(<DictationLanguageScreen />);

    await act(async () => {
      fireEvent.press(screen.getByTestId('dictation-remove-speech-model'));
    });

    expect(deleteModelFiles).not.toHaveBeenCalled();
  });

  it('blocks the removal while a speech model is downloading', () => {
    useSTTStore.setState({ fetchingKind: 'multilingual' });
    render(<DictationLanguageScreen />);

    expect(
      screen.getByTestId('dictation-remove-speech-model').props
        .accessibilityState
    ).toMatchObject({ disabled: true });
  });
});
