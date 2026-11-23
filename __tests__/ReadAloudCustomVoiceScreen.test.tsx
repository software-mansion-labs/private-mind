import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';
import ReadAloudCustomVoiceScreen from '../app/(modals)/read-aloud-custom-voice';
import { useCustomVoiceStore } from '../store/customVoiceStore';
import { decodePickedVoiceFile } from '../utils/decodeVoiceFile';
import { CUSTOM_VOICE_TRANSCRIPT_MAX_LENGTH } from '../constants/read-aloud';
import {
  CUSTOM_VOICE_TRANSCRIPT_EMPTY_MESSAGE,
  CUSTOM_VOICE_TRANSCRIPT_TOO_LONG_MESSAGE,
} from '../utils/customVoiceFormat';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, push: jest.fn() }),
}));

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

jest.mock('../components/GlassScreenHeader', () => ({
  __esModule: true,
  default: () => null,
  useGlassScreenHeaderHeight: () => 0,
}));

jest.mock('../components/CustomKeyboardAvoidingView', () => ({
  CustomKeyboardAvoidingView: ({ children }: { children: React.ReactNode }) =>
    children,
}));

jest.mock('../components/settings/SettingsToggleRow', () => {
  const { Pressable } = require('react-native');
  return {
    SettingsToggleRow: ({
      onValueChange,
    }: {
      onValueChange: (value: boolean) => void;
    }) => <Pressable testID="consent" onPress={() => onValueChange(true)} />,
  };
});

const mockAbort = jest.fn();
jest.mock('../hooks/useVoiceRecorder', () => ({
  useVoiceRecorder: () => ({
    recording: false,
    seconds: 0,
    start: jest.fn(),
    stop: jest.fn(),
    abort: mockAbort,
  }),
}));

jest.mock('../utils/decodeVoiceFile', () => ({
  decodePickedVoiceFile: jest.fn(),
}));

const mockSetReadAloudVoice = jest.fn();
jest.mock('../store/settingsStore', () => ({
  useSettingsStore: (
    select: (state: { setReadAloudVoice: jest.Mock }) => unknown
  ) => select({ setReadAloudVoice: mockSetReadAloudVoice }),
}));

jest.mock('../store/customVoiceStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useCustomVoiceStore: create(() => ({
      phase: 'idle',
      downloadProgress: 0,
      create: jest.fn(),
      cancel: jest.fn(),
    })),
  };
});

const setStore = (state: Record<string, unknown>) =>
  useCustomVoiceStore.setState(state as never);
const store = () => useCustomVoiceStore.getState();

const pickFile = async () => {
  (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///cache/voice.m4a', name: 'voice.m4a' }],
  });
  (decodePickedVoiceFile as jest.Mock).mockResolvedValue(
    new Float32Array(48_000)
  );
  fireEvent.press(screen.getByText('Choose audio file'));
  await screen.findByText(/Using voice.m4a/);
};

const fillAndConfirm = (transcript: string) => {
  fireEvent.changeText(
    screen.getByLabelText('What is said in the audio'),
    transcript
  );
  fireEvent.changeText(screen.getByLabelText('Name of the voice'), 'Mine');
  fireEvent.press(screen.getByTestId('consent'));
};

beforeEach(() => {
  jest.clearAllMocks();
  setStore({ phase: 'idle', create: jest.fn(), cancel: jest.fn() });
});

describe('the custom voice screen', () => {
  it('cancels a running creation when the screen unmounts', () => {
    const view = render(<ReadAloudCustomVoiceScreen />);
    view.unmount();
    expect(store().cancel).toHaveBeenCalled();
  });

  it('does not pop another screen when creation resolves after unmount', async () => {
    let finish: (info: unknown) => void = () => {};
    setStore({
      create: jest.fn(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          })
      ),
    });
    const view = render(<ReadAloudCustomVoiceScreen />);
    await pickFile();
    fillAndConfirm('Hello there.');
    fireEvent.press(screen.getByText('Create voice'));
    await waitFor(() => expect(store().create).toHaveBeenCalled());

    view.unmount();
    finish({ id: 'v1', name: 'Mine', language: 'en' });
    await Promise.resolve();
    await Promise.resolve();

    expect(mockBack).not.toHaveBeenCalled();
  });

  it('goes back once when creation resolves while the screen is open', async () => {
    setStore({
      create: jest.fn(async () => ({ id: 'v1', name: 'Mine', language: 'en' })),
    });
    render(<ReadAloudCustomVoiceScreen />);
    await pickFile();
    fillAndConfirm('Hello there.');
    fireEvent.press(screen.getByText('Create voice'));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockSetReadAloudVoice).toHaveBeenCalledWith('en', 'custom:v1');
  });

  it('disables the language chooser while a voice is being created', () => {
    setStore({ phase: 'encoding' });
    render(<ReadAloudCustomVoiceScreen />);
    expect(
      screen.getByTestId('settings-choice-de').props.accessibilityState
    ).toMatchObject({ disabled: true });
  });

  it('keeps the language chooser enabled otherwise', () => {
    render(<ReadAloudCustomVoiceScreen />);
    expect(
      screen.getByTestId('settings-choice-de').props.accessibilityState
    ).toMatchObject({ disabled: false });
  });

  it('forgets the typed file transcript and stops recording when the language changes', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    await pickFile();
    fireEvent.changeText(
      screen.getByLabelText('What is said in the audio'),
      'Hello there.'
    );
    fireEvent.press(screen.getByTestId('settings-choice-de'));
    expect(mockAbort).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('What is said in the audio').props.value).toBe(
      ''
    );
  });

  it('labels the name input and the transcript input', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    expect(screen.getByLabelText('Name of the voice')).toBeTruthy();
    await pickFile();
    expect(screen.getByLabelText('What is said in the audio')).toBeTruthy();
  });

  it('asks for a transcript and blocks Create while it is empty', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    await pickFile();
    fireEvent.changeText(screen.getByLabelText('Name of the voice'), 'Mine');
    fireEvent.press(screen.getByTestId('consent'));
    expect(
      screen.getByText(CUSTOM_VOICE_TRANSCRIPT_EMPTY_MESSAGE)
    ).toBeTruthy();
    fireEvent.press(screen.getByText('Create voice'));
    expect(store().create).not.toHaveBeenCalled();
  });

  it('says so and blocks Create while the transcript is too long', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    await pickFile();
    fillAndConfirm('a'.repeat(CUSTOM_VOICE_TRANSCRIPT_MAX_LENGTH + 1));
    expect(
      screen.getByText(CUSTOM_VOICE_TRANSCRIPT_TOO_LONG_MESSAGE)
    ).toBeTruthy();
    fireEvent.press(screen.getByText('Create voice'));
    expect(store().create).not.toHaveBeenCalled();
  });

  it('decodes the picked file through the helper that discards the cache copy', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    await pickFile();
    expect(decodePickedVoiceFile).toHaveBeenCalledWith(
      'file:///cache/voice.m4a'
    );
  });
});
