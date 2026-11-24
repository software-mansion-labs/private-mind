import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';
import ReadAloudCustomVoiceScreen from '../app/(modals)/read-aloud-custom-voice';
import { useCustomVoiceStore } from '../store/customVoiceStore';
import { useReadAloudVoicesLanguageStore } from '../store/readAloudVoicesLanguageStore';
import { decodePickedVoiceFile } from '../utils/decodeVoiceFile';
import { whisperLanguageFor } from '../utils/voiceTranscript';
import {
  CUSTOM_VOICE_SENTENCES,
  CUSTOM_VOICE_TRANSCRIPT_MAX_LENGTH,
  VOICE_SAMPLE_RATE,
} from '../constants/read-aloud';
import {
  CUSTOM_VOICE_TRANSCRIPT_EMPTY_MESSAGE,
  CUSTOM_VOICE_TRANSCRIPT_TOO_LONG_MESSAGE,
} from '../utils/customVoiceFormat';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('react-native-gesture-handler', () => {
  const { Pressable, ScrollView } = require('react-native');
  return { Pressable, ScrollView };
});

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

jest.mock('../components/bottomSheets/BackDismissibleSheetModal', () => {
  const MockReact = require('react') as typeof import('react');
  return ({
    ref,
    children,
  }: {
    ref: React.Ref<unknown>;
    children: React.ReactNode;
  }) => {
    MockReact.useImperativeHandle(ref, () => ({
      present: jest.fn(),
      dismiss: jest.fn(),
    }));
    return children;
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

const mockRecorder = {
  recording: false,
  seconds: 0,
  start: jest.fn(),
  stop: jest.fn(),
  abort: jest.fn(),
  onClip: (_clip: Float32Array) => {},
};
jest.mock('../hooks/useVoiceRecorder', () => ({
  useVoiceRecorder: ({ onClip }: { onClip: (clip: Float32Array) => void }) => {
    mockRecorder.onClip = onClip;
    return mockRecorder;
  },
}));

jest.mock('../utils/decodeVoiceFile', () => ({
  decodePickedVoiceFile: jest.fn(),
}));

jest.mock('../utils/voiceTranscript', () => {
  const actual = jest.requireActual('../utils/voiceTranscript');
  return { ...actual, whisperLanguageFor: jest.fn(actual.whisperLanguageFor) };
});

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
      checkReading: jest.fn(),
      transcribeFile: jest.fn(),
      create: jest.fn(),
      cancel: jest.fn(),
    })),
  };
});

const ENGLISH_AS_HEARD = CUSTOM_VOICE_SENTENCES.en
  .toLowerCase()
  .replace(/[.,]/g, '');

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
  await screen.findByLabelText('Sample: voice.m4a · 2 s');
  await waitFor(() => expect(store().transcribeFile).toHaveBeenCalled());
  await act(async () => {});
};

const transcriptField = () =>
  screen.getByLabelText('What is said in the audio');

const createFromRecording = async () => {
  recordSeconds(8);
  await act(async () => {});
  fireEvent.changeText(screen.getByLabelText('Name of the voice'), 'Mine');
  fireEvent.press(screen.getByTestId('consent'));
  fireEvent.press(screen.getByText('Create voice'));
  await waitFor(() => expect(store().create).toHaveBeenCalled());
  return (store().create as jest.Mock).mock.calls[0][0].transcript;
};

const recordSeconds = (seconds: number) =>
  act(() => mockRecorder.onClip(new Float32Array(seconds * VOICE_SAMPLE_RATE)));

const chooseLanguage = (language: string) =>
  fireEvent.press(screen.getByTestId(`read-aloud-language-${language}`));

const languageRow = () => screen.getByLabelText(/^Language:/);
const recordButton = () => screen.getByTestId('custom-voice-record');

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
  mockRecorder.recording = false;
  mockRecorder.seconds = 0;
  useReadAloudVoicesLanguageStore.setState({ language: 'en' });
  setStore({
    phase: 'idle',
    checkReading: jest.fn(async () => true),
    transcribeFile: jest.fn(async () => ENGLISH_AS_HEARD),
    create: jest.fn(),
    cancel: jest.fn(),
  });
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

  it('starts in the language chosen on the Voice page', () => {
    useReadAloudVoicesLanguageStore.setState({ language: 'de' });
    render(<ReadAloudCustomVoiceScreen />);
    expect(languageRow().props.accessibilityLabel).toMatch(/German/);
    expect(screen.getByText(CUSTOM_VOICE_SENTENCES.de)).toBeTruthy();
  });

  it('disables the language row while a voice is being created', () => {
    setStore({ phase: 'encoding' });
    render(<ReadAloudCustomVoiceScreen />);
    expect(languageRow().props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  it('shows only the timer next to the record button while recording', () => {
    mockRecorder.recording = true;
    mockRecorder.seconds = 7.6;
    render(<ReadAloudCustomVoiceScreen />);
    expect(
      screen.queryByText('Tap to stop when you finish.', {
        includeHiddenElements: true,
      })
    ).toBeNull();
  });

  it('names the language on the Language row instead of a section header', () => {
    useReadAloudVoicesLanguageStore.setState({ language: 'de' });
    render(<ReadAloudCustomVoiceScreen />);
    expect(within(languageRow()).getByText('Language')).toBeTruthy();
    expect(within(languageRow()).getByText(/^German/)).toBeTruthy();
    expect(screen.queryByText('Change')).toBeNull();
  });

  it('keeps the language row enabled otherwise', () => {
    render(<ReadAloudCustomVoiceScreen />);
    expect(languageRow().props.accessibilityState).toMatchObject({
      disabled: false,
    });
  });

  it('replaces the file transcript with one heard in the new language and stops recording when the language changes', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    await pickFile();
    fireEvent.changeText(transcriptField(), 'Hello there.');
    (store().transcribeFile as jest.Mock).mockResolvedValueOnce(
      'Guten Morgen.'
    );
    chooseLanguage('de');
    expect(mockRecorder.abort).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Sample: voice.m4a · 2 s')).toBeTruthy();
    await waitFor(() =>
      expect(transcriptField().props.value).toBe('Guten Morgen.')
    );
    expect(store().transcribeFile).toHaveBeenLastCalledWith(
      expect.any(Float32Array),
      'de'
    );
  });

  it('discards a recording when the language changes', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    recordSeconds(8);
    await act(async () => {});
    expect(screen.getByLabelText('Sample: Recording · 8 s')).toBeTruthy();
    chooseLanguage('de');
    expect(screen.queryByLabelText(/^Sample:/)).toBeNull();
    expect(recordButton()).toBeTruthy();
    expect(screen.getByText(CUSTOM_VOICE_SENTENCES.de)).toBeTruthy();
  });

  it('keeps everything when the same language is picked again', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    recordSeconds(8);
    await act(async () => {});
    chooseLanguage('en');
    expect(mockRecorder.abort).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Sample: Recording · 8 s')).toBeTruthy();
  });

  it('starts recording from the round record button', () => {
    render(<ReadAloudCustomVoiceScreen />);
    expect(recordButton().props.accessibilityLabel).toBe('Record');
    expect(recordButton().props.accessibilityHint).toBe(
      'Read the sentence aloud, in a quiet place.'
    );
    fireEvent.press(recordButton());
    expect(mockRecorder.start).toHaveBeenCalledTimes(1);
  });

  it('turns the record button into a stop button with the elapsed time while recording', () => {
    mockRecorder.recording = true;
    mockRecorder.seconds = 7.6;
    render(<ReadAloudCustomVoiceScreen />);
    expect(recordButton().props.accessibilityLabel).toBe('Stop recording');
    expect(recordButton().props.accessibilityValue).toEqual({
      text: '7 of 20 seconds',
    });
    expect(recordButton().props.accessibilityHint).toBe(
      'Tap to stop when you finish.'
    );
    expect(
      screen.getByText('0:07 / 0:20', { includeHiddenElements: true })
    ).toBeTruthy();
    fireEvent.press(recordButton());
    expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
  });

  it('offers both recording and choosing a file before a sample exists', () => {
    render(<ReadAloudCustomVoiceScreen />);
    expect(screen.getByRole('button', { name: 'Record' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Choose audio file' })
    ).toBeTruthy();
  });

  it('does not let a file be picked while recording', () => {
    mockRecorder.recording = true;
    render(<ReadAloudCustomVoiceScreen />);
    fireEvent.press(screen.getByText('Choose audio file'));
    expect(DocumentPicker.getDocumentAsync).not.toHaveBeenCalled();
  });

  it('creates a voice from a recording with the sentence as its transcript', async () => {
    setStore({
      create: jest.fn(async () => ({ id: 'v2', name: 'Mine', language: 'en' })),
    });
    render(<ReadAloudCustomVoiceScreen />);
    recordSeconds(8);
    await act(async () => {});
    expect(screen.queryByLabelText('What is said in the audio')).toBeNull();
    fireEvent.changeText(screen.getByLabelText('Name of the voice'), 'Mine');
    fireEvent.press(screen.getByTestId('consent'));
    fireEvent.press(screen.getByText('Create voice'));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(store().create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Mine',
        language: 'en',
        transcript: CUSTOM_VOICE_SENTENCES.en,
      })
    );
  });

  it("shows the new voice's language on the Voice page after creating it", async () => {
    setStore({
      create: jest.fn(async () => ({ id: 'v3', name: 'Moja', language: 'de' })),
    });
    render(<ReadAloudCustomVoiceScreen />);
    chooseLanguage('de');
    recordSeconds(8);
    await act(async () => {});
    fireEvent.changeText(screen.getByLabelText('Name of the voice'), 'Moja');
    fireEvent.press(screen.getByTestId('consent'));
    fireEvent.press(screen.getByText('Create voice'));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(useReadAloudVoicesLanguageStore.getState().language).toBe('de');
  });

  it('removes the sample and brings the recorder back', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    await pickFile();
    fireEvent.press(screen.getByLabelText('Remove sample'));
    expect(screen.queryByLabelText(/^Sample:/)).toBeNull();
    expect(screen.queryByLabelText('What is said in the audio')).toBeNull();
    expect(recordButton()).toBeTruthy();
  });

  it('blocks Create until consent is given', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    await pickFile();
    fireEvent.changeText(
      screen.getByLabelText('What is said in the audio'),
      'Hello there.'
    );
    fireEvent.changeText(screen.getByLabelText('Name of the voice'), 'Mine');
    fireEvent.press(screen.getByText('Create voice'));
    expect(store().create).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('consent'));
    fireEvent.press(screen.getByText('Create voice'));
    expect(store().create).toHaveBeenCalledTimes(1);
  });

  it('shows the progress with Cancel in place of Create while creating', () => {
    setStore({ phase: 'downloading', downloadProgress: 0.42 });
    render(<ReadAloudCustomVoiceScreen />);
    expect(screen.queryByText('Create voice')).toBeNull();
    expect(screen.getByText('Downloading voice files… 42%')).toBeTruthy();
    fireEvent.press(screen.getByText('Cancel'));
    expect(store().cancel).toHaveBeenCalledTimes(1);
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
    fireEvent.changeText(transcriptField(), '  ');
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

  it('checks a recording against the sentence in its language', async () => {
    render(<ReadAloudCustomVoiceScreen />);
    recordSeconds(8);
    await waitFor(() =>
      expect(store().checkReading).toHaveBeenCalledWith(
        expect.any(Float32Array),
        'en',
        CUSTOM_VOICE_SENTENCES.en
      )
    );
  });

  it('keeps Create disabled until the recording has been checked', async () => {
    let finish: (accepted: boolean) => void = () => {};
    setStore({
      checkReading: jest.fn(
        () =>
          new Promise<boolean>((resolve) => {
            finish = resolve;
          })
      ),
    });
    render(<ReadAloudCustomVoiceScreen />);
    recordSeconds(8);
    fireEvent.changeText(screen.getByLabelText('Name of the voice'), 'Mine');
    fireEvent.press(screen.getByTestId('consent'));
    fireEvent.press(screen.getByText('Create voice'));
    expect(store().create).not.toHaveBeenCalled();
    await act(async () => finish(true));
    fireEvent.press(screen.getByText('Create voice'));
    expect(store().create).toHaveBeenCalledWith(
      expect.objectContaining({ transcript: CUSTOM_VOICE_SENTENCES.en })
    );
  });

  it('drops a recording that did not match the sentence and offers the recorder again', async () => {
    setStore({ checkReading: jest.fn(async () => false) });
    render(<ReadAloudCustomVoiceScreen />);
    recordSeconds(8);
    await waitFor(() => expect(screen.queryByLabelText(/^Sample:/)).toBeNull());
    expect(recordButton()).toBeTruthy();
    expect(store().create).not.toHaveBeenCalled();
  });

  it('fills the file transcript with what Whisper heard and lets it be edited', async () => {
    setStore({
      transcribeFile: jest.fn(async () => 'Good morning, everyone.'),
      create: jest.fn(async () => null),
    });
    render(<ReadAloudCustomVoiceScreen />);
    await pickFile();
    expect(transcriptField().props.value).toBe('Good morning, everyone.');
    fillAndConfirm('Good morning, everybody.');
    fireEvent.press(screen.getByText('Create voice'));
    expect(store().create).toHaveBeenCalledWith(
      expect.objectContaining({ transcript: 'Good morning, everybody.' })
    );
  });

  it('drops a recording that could not be understood and offers the recorder again', async () => {
    setStore({ checkReading: jest.fn(async () => false) });
    render(<ReadAloudCustomVoiceScreen />);
    recordSeconds(8);
    await waitFor(() => expect(screen.queryByLabelText(/^Sample:/)).toBeNull());
    expect(recordButton()).toBeTruthy();
    expect(store().create).not.toHaveBeenCalled();
  });

  it('drops a file that could not be transcribed reliably', async () => {
    setStore({ transcribeFile: jest.fn(async () => null) });
    render(<ReadAloudCustomVoiceScreen />);
    (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///cache/voice.m4a', name: 'voice.m4a' }],
    });
    (decodePickedVoiceFile as jest.Mock).mockResolvedValue(
      new Float32Array(48_000)
    );
    fireEvent.press(screen.getByText('Choose audio file'));
    await waitFor(() => expect(store().transcribeFile).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByLabelText(/^Sample:/)).toBeNull());
    expect(screen.queryByLabelText('What is said in the audio')).toBeNull();
  });

  it('says it is checking the recording while Whisper listens', () => {
    setStore({ phase: 'transcribing' });
    render(<ReadAloudCustomVoiceScreen />);
    expect(screen.queryByText('Create voice')).toBeNull();
    expect(screen.getByText('Checking the recording…')).toBeTruthy();
    fireEvent.press(screen.getByText('Cancel'));
    expect(store().cancel).toHaveBeenCalledTimes(1);
  });

  describe('for a language Whisper cannot check', () => {
    beforeEach(() => {
      (whisperLanguageFor as jest.Mock).mockReturnValue(null);
    });

    afterEach(() => {
      (whisperLanguageFor as jest.Mock).mockImplementation(
        jest.requireActual('../utils/voiceTranscript').whisperLanguageFor
      );
    });

    it('creates from a recording with the written sentence, unchecked', async () => {
      render(<ReadAloudCustomVoiceScreen />);
      expect(await createFromRecording()).toBe(CUSTOM_VOICE_SENTENCES.en);
      expect(store().checkReading).not.toHaveBeenCalled();
    });

    it('leaves the file transcript for the owner to type', async () => {
      render(<ReadAloudCustomVoiceScreen />);
      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
        canceled: false,
        assets: [{ uri: 'file:///cache/voice.m4a', name: 'voice.m4a' }],
      });
      (decodePickedVoiceFile as jest.Mock).mockResolvedValue(
        new Float32Array(48_000)
      );
      fireEvent.press(screen.getByText('Choose audio file'));
      await screen.findByLabelText('Sample: voice.m4a · 2 s');
      expect(transcriptField().props.value).toBe('');
      expect(store().transcribeFile).not.toHaveBeenCalled();
    });
  });
});
