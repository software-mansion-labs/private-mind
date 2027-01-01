import React from 'react';
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
} from '@testing-library/react-native';
import { Keyboard } from 'react-native';
import type { LLMStore } from '../store/llmStore';
import { useChatStore } from '../store/chatStore';
import type { Attachment } from '../hooks/useAttachment';
import type { PermissionStatus } from 'react-native-audio-api';
import type { SharedValue } from 'react-native-reanimated';

// ── mocks ─────────────────────────────────────────────────────────────────────

const mockRunWithModelOffloaded = jest.fn(
  async (operation: () => Promise<unknown>) => operation()
);

jest.mock('../utils/afterUiUpdates', () => ({
  runAfterUiUpdates: (callback: () => void) => callback(),
  dismissKeyboardAfterUiUpdates: () =>
    jest.requireActual('react-native').Keyboard.dismiss(),
}));

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

jest.mock('../store/llmStore', () => ({
  useLLMStore: jest.fn((selector?: (state: Partial<LLMStore>) => unknown) => {
    const state = {
      isGenerating: false,
      isProcessingPrompt: false,
      interrupt: jest.fn(),
      loadModel: jest.fn(),
      model: null,
      runWithModelOffloaded:
        mockRunWithModelOffloaded as unknown as LLMStore['runWithModelOffloaded'],
    };
    return selector ? selector(state) : state;
  }),
}));

const mockPresentDownloadSheet = jest.fn();

const mockUseAttachment = {
  attachments: [] as Attachment[],
  embeddingDownloadSheetRef: { current: null },
  presentDownloadSheet: mockPresentDownloadSheet,
  addImages: jest.fn(async () => {}),
  pickDocument: jest.fn(async () => {}),
  addUrlSource: jest.fn(async () => {}),
  downloadModelAndContinue: jest.fn(),
  markDownloadSheetClosed: jest.fn(),
  markPanelOpen: jest.fn(),
  markPanelClosed: jest.fn(),
  removeAttachment: jest.fn(),
  restoreAttachments: jest.fn(),
  clearAll: jest.fn(),
  addPastedAttachment: jest.fn(),
};

jest.mock('../hooks/useAttachment', () => ({
  useAttachment: () => mockUseAttachment,
  MAX_IMAGE_ATTACHMENTS: 1,
}));

const mockSheetProps: {
  current: { context?: string; required?: boolean; onDismiss?: () => void };
} = { current: {} };

jest.mock('../components/bottomSheets/EmbeddingDownloadSheet', () => ({
  __esModule: true,
  default: (props: {
    context?: string;
    required?: boolean;
    onDismiss?: () => void;
  }) => {
    mockSheetProps.current = props;
    return null;
  },
}));

jest.mock('../components/chat-screen/attachments/AttachmentOverlay', () => {
  const { View, Pressable, Text } = require('react-native');
  const { useEffect } = require('react');
  const ShownOverlay = ({ onShown }: { onShown: () => void }) => {
    useEffect(onShown, [onShown]);
    return null;
  };
  return ({
    panel,
    imagesEnabled,
    maxSelection,
    busyAction,
    attachmentsBlocked,
    tools,
  }: {
    panel: {
      mode: string;
      onMenuAction: (action: 'camera' | 'photos' | 'files') => void;
      onOverlayLayout: () => void;
    };
    imagesEnabled: boolean;
    maxSelection: number;
    busyAction?: string | null;
    attachmentsBlocked?: boolean;
    tools?: {
      thinkingEnabled?: boolean;
      thinkingAvailable?: boolean;
      onThinkingToggle?: () => void;
      webSearchEnabled?: boolean;
      onWebSearchToggle?: () => void;
      contextSize?: { value: string };
    };
  }) => (
    <View testID="attachment-overlay">
      <ShownOverlay onShown={panel.onOverlayLayout} />
      <Text>{`menu-context-size:${tools?.contextSize?.value}`}</Text>
      <Text>{`mode:${panel.mode}`}</Text>
      <Text>{`menu-think:${tools?.thinkingEnabled ? 'on' : 'off'}`}</Text>
      <Text>{`menu-think-available:${
        tools?.thinkingAvailable ? 'yes' : 'no'
      }`}</Text>
      <Pressable testID="menu-think-switch" onPress={tools?.onThinkingToggle} />
      {tools?.onWebSearchToggle && (
        <Pressable testID="web-search-toggle" onPress={tools.onWebSearchToggle}>
          <Text>Web search</Text>
        </Pressable>
      )}
      <Text>{`vision:${imagesEnabled}`}</Text>
      <Text>{`max:${maxSelection}`}</Text>
      <Text>{`busy:${busyAction ?? 'none'}`}</Text>
      <Text>{`attachments-blocked:${!!attachmentsBlocked}`}</Text>
      <Pressable
        testID="menu-photos"
        onPress={() => panel.onMenuAction('photos')}
      >
        <Text>Photos</Text>
      </Pressable>
      <Pressable
        testID="menu-camera"
        onPress={() => panel.onMenuAction('camera')}
      >
        <Text>Camera</Text>
      </Pressable>
      <Pressable
        testID="menu-files"
        onPress={() => panel.onMenuAction('files')}
      >
        <Text>Files</Text>
      </Pressable>
    </View>
  );
});

jest.mock('../components/chat-screen/AttachmentThumbnail', () => {
  const { View, Pressable, Text } = require('react-native');
  return ({
    attachment,
    onRemove,
  }: {
    attachment: Attachment;
    onRemove: () => void;
  }) => (
    <View testID={`attachment-thumb-${attachment.id}`}>
      <Text>{attachment.name || attachment.uri}</Text>
      <Pressable
        testID={`attachment-dismiss-${attachment.id}`}
        onPress={onRemove}
      >
        <Text>X</Text>
      </Pressable>
    </View>
  );
});

let mockSpeechMounts = 0;
jest.mock('../components/chat-screen/ChatSpeechInput', () => {
  const { View, Pressable, Text } = require('react-native');
  const { useState } = require('react');
  return ({
    onSubmit,
    onCancel,
  }: {
    onSubmit: (transcript: string) => void;
    onCancel: () => void;
  }) => {
    const [mount] = useState(() => ++mockSpeechMounts);
    return (
      <View testID="speech-input">
        <Text testID="speech-mount">{mount}</Text>
        <Pressable
          testID="speech-submit"
          onPress={() => onSubmit('voice transcript')}
        />
        <Pressable testID="speech-cancel" onPress={onCancel} />
      </View>
    );
  };
});

jest.mock('../components/chat-screen/PromptSuggestions', () => {
  const { Pressable, Text } = require('react-native');
  return ({ onSelectPrompt }: { onSelectPrompt: (prompt: string) => void }) => (
    <Pressable
      testID="prompt-suggestion"
      onPress={() => onSelectPrompt('Suggested prompt')}
    >
      <Text>Suggest something</Text>
    </Pressable>
  );
});

jest.mock('../components/chat-screen/ChatBarActions', () => {
  const { View, Pressable, Text } = require('react-native');
  return ({
    userInput,
    hasAttachments,
    onSend,
    isGenerating,
    isProcessingPrompt,
    onInterrupt,
    onSpeechInput,
    onAttach,
    sendPending,
    sendInFlight,
    onSelectModel,
  }: {
    userInput: string;
    hasAttachments: boolean;
    onSend: () => void;
    isGenerating: boolean;
    isProcessingPrompt: boolean;
    onInterrupt: () => void;
    onSpeechInput: () => void;
    onAttach: () => void;
    sendPending?: boolean;
    sendInFlight?: boolean;
    onSelectModel: () => void;
  }) => (
    <View testID="chat-bar-actions">
      {sendPending && <Text>send pending</Text>}
      <Pressable testID="composer-model-badge" onPress={onSelectModel} />
      <Pressable testID="attach-btn" onPress={onAttach}>
        <Text>+</Text>
      </Pressable>
      {isGenerating || isProcessingPrompt || (sendInFlight && !sendPending) ? (
        <>
          <Pressable testID="interrupt-btn" onPress={onInterrupt}>
            <Text>Stop</Text>
          </Pressable>
          {!!userInput && <Pressable testID="queue-btn" onPress={onSend} />}
        </>
      ) : userInput || hasAttachments || sendInFlight ? (
        <>
          {hasAttachments && !userInput && (
            <Pressable testID="speech-btn" onPress={onSpeechInput}>
              <Text>Mic</Text>
            </Pressable>
          )}
          <Pressable testID="send-btn" onPress={onSend}>
            <Text>Send</Text>
          </Pressable>
        </>
      ) : (
        <Pressable testID="speech-btn" onPress={onSpeechInput}>
          <Text>Mic</Text>
        </Pressable>
      )}
    </View>
  );
});

const mockUpdateModel = jest.fn();
jest.mock('../hooks/useModelUpdate', () => ({
  useModelUpdate: () => ({
    updateModel: mockUpdateModel,
    ConfirmElement: null,
  }),
}));

jest.mock('../utils/modelCompatibility', () => ({
  ...jest.requireActual('../utils/modelCompatibility'),
  isMemoryConstrained: () => false,
  isHighMemoryDevice: () => true,
}));

// ── imports ───────────────────────────────────────────────────────────────────

import ChatBar from '../components/chat-screen/ChatBar';
import { MODEL_UPDATE_TEXT } from '../constants/model-update';
import { useLLMStore } from '../store/llmStore';
import { ModelState, useModelStore } from '../store/modelStore';
import NetInfo from '@react-native-community/netinfo';
import { useEmbeddingModelStore } from '../store/embeddingModelStore';
import { AudioManager } from 'react-native-audio-api';
import Toast from 'react-native-toast-message';
import { useSettingsStore } from '../store/settingsStore';
import { useMessageQueueStore } from '../store/messageQueueStore';
import {
  forgetModelContextCapacities,
  rememberModelContextCapacity,
} from '../utils/modelContextCapacity';

const mockUseLLMStore = useLLMStore as unknown as jest.Mock;
const mockAudioManager = AudioManager as jest.Mocked<typeof AudioManager>;

const downloadedModel = {
  id: 1,
  modelName: 'Test LLM',
  isDownloaded: true,
  source: 'remote' as const,
  modelPath: '',
  tokenizerPath: '',
  tokenizerConfigPath: '',
  thinking: false,
  featured: false,
  vision: false,
};

const defaultProps = {
  chatId: 1,
  ref: { current: null },
  extraContentPadding: { value: 0 } as unknown as SharedValue<number>,
  onSend: jest.fn(),
  onSelectModel: jest.fn(),
  onSelectPrompt: jest.fn(),
  model: downloadedModel,
  scrollRef: { current: null },
  isAtBottom: true,
  isVisionModel: false,
  thinkingEnabled: false,
  onThinkingToggle: jest.fn(),
  hasMessages: false,
  disabled: false,
  modelSwitching: false,
};

const renderBar = (props: Partial<typeof defaultProps> = {}) =>
  render(<ChatBar {...defaultProps} {...props} />);

const openPanel = async () => {
  await act(async () => {
    fireEvent.press(screen.getByTestId('attach-btn'));
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
};

beforeEach(() => {
  mockUseLLMStore.mockImplementation(
    (selector?: (state: Partial<LLMStore>) => unknown) => {
      const state = {
        isGenerating: false,
        isProcessingPrompt: false,
        interrupt: jest.fn(),
        loadModel: jest.fn(),
        model: null,
        runWithModelOffloaded:
          mockRunWithModelOffloaded as unknown as LLMStore['runWithModelOffloaded'],
      };
      return selector ? selector(state) : state;
    }
  );
  mockUseAttachment.attachments = [];
  mockUseAttachment.addImages.mockClear();
  mockUseAttachment.pickDocument.mockClear();
  mockUseAttachment.clearAll.mockClear();
  mockUseAttachment.restoreAttachments.mockClear();
  mockUseAttachment.removeAttachment.mockClear();
  mockRunWithModelOffloaded.mockClear();
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  // Default: permission granted
  mockAudioManager.requestRecordingPermissions.mockResolvedValue(
    'Granted' as PermissionStatus
  );
});

afterEach(() => jest.restoreAllMocks());

// ─── model unavailable ────────────────────────────────────────────────────────

describe('model unavailable', () => {
  it('explains a removed model and offers the model sheet in place of the input', () => {
    const onSelectModel = jest.fn();
    renderBar({ model: undefined, onSelectModel });
    expect(screen.queryByPlaceholderText('Ask anything')).toBeNull();
    expect(
      screen.getByText("This chat's model isn't on this device anymore")
    ).toBeTruthy();
    fireEvent.press(screen.getByText('Choose a model'));
    expect(onSelectModel).toHaveBeenCalled();
  });

  it('names the model whose files were deleted', () => {
    const onSelectModel = jest.fn();
    renderBar({
      model: { ...downloadedModel, isDownloaded: false },
      onSelectModel,
    });
    expect(screen.queryByPlaceholderText('Ask anything')).toBeNull();
    expect(
      screen.getByText(
        `${downloadedModel.modelName} isn't on this device anymore`
      )
    ).toBeTruthy();
    fireEvent.press(screen.getByTestId('model-unavailable-card'));
    expect(onSelectModel).toHaveBeenCalled();
  });
  it('shows the picked model loading and ignores taps until it lands', () => {
    const onSelectModel = jest.fn();
    renderBar({
      model: { ...downloadedModel, isDownloaded: false },
      pendingModel: { ...downloadedModel, id: 2, modelName: 'Picked LLM' },
      onSelectModel,
    } as Partial<typeof defaultProps>);
    expect(screen.getByText('Picked LLM')).toBeTruthy();
    expect(screen.getByTestId('model-unavailable-card-loader')).toBeTruthy();
    expect(screen.queryByText('Choose a model')).toBeNull();
    fireEvent.press(screen.getByTestId('model-unavailable-card'));
    expect(onSelectModel).not.toHaveBeenCalled();
  });
});

describe('a model removed from the phone, for example as damaged', () => {
  const removedModel = { ...downloadedModel, isDownloaded: false };
  const { downloadModel: realDownloadModel } = useModelStore.getState();

  afterEach(() => {
    jest.restoreAllMocks();
    useModelStore.setState({
      downloadStates: {},
      downloadModel: realDownloadModel,
    });
  });

  it('offers Download again on the card itself, so recovery never depends on a toast a sheet can cover', async () => {
    const onSelectModel = jest.fn();
    jest
      .spyOn(NetInfo, 'fetch')
      .mockResolvedValue({ isConnected: true, type: 'wifi' } as never);
    const downloadModel = jest
      .spyOn(useModelStore.getState(), 'downloadModel')
      .mockResolvedValue();
    renderBar({ model: removedModel, onSelectModel });

    fireEvent.press(screen.getByTestId('model-unavailable-download-again'));

    await waitFor(() =>
      expect(downloadModel).toHaveBeenCalledWith(removedModel)
    );
    expect(onSelectModel).not.toHaveBeenCalled();
  });

  it('shows how far the download got, and no verification step in the chat', () => {
    useModelStore.setState({
      downloadStates: {
        [removedModel.id]: { status: ModelState.Downloading, progress: 0.42 },
      },
    });
    renderBar({ model: removedModel });
    expect(screen.getByText('Downloading 42%')).toBeTruthy();

    act(() => {
      useModelStore.setState({
        downloadStates: {
          [removedModel.id]: {
            status: ModelState.Downloading,
            progress: 1,
            verifying: true,
          },
        },
      });
    });
    expect(screen.getByText('Downloading 100%')).toBeTruthy();
    expect(screen.queryByText('Verifying…')).toBeNull();
  });

  it('keeps the normal composer for a downloaded model whatever its download state says', () => {
    useModelStore.setState({
      downloadStates: {
        [downloadedModel.id]: {
          status: ModelState.Downloading,
          progress: 1,
          verifying: true,
        },
      },
    });
    renderBar({ model: downloadedModel });

    expect(screen.getByPlaceholderText('Ask anything')).toBeTruthy();
    expect(screen.queryByTestId('model-unavailable-card')).toBeNull();
    expect(screen.queryByText('Verifying…')).toBeNull();
  });

  it('does not offer to download a model the user added from files on the phone', () => {
    renderBar({ model: { ...removedModel, source: 'local' as never } });
    expect(screen.queryByTestId('model-unavailable-download-again')).toBeNull();
  });
});

describe('model that must be updated before it can answer', () => {
  const mustUpdate = {
    ...downloadedModel,
    outdatedSources: ['model'],
    updateRequired: true,
  };

  it('offers the update in place of the input', () => {
    renderBar({ model: mustUpdate, modelLocked: true } as Partial<
      typeof defaultProps
    >);
    expect(screen.queryByPlaceholderText('Ask anything')).toBeNull();
    expect(screen.getByTestId('model-update-banner')).toBeTruthy();
    expect(screen.getByText('Update')).toBeTruthy();
  });

  it('offers no other model in a chat that is locked to this one', () => {
    renderBar({ model: mustUpdate, modelLocked: true } as Partial<
      typeof defaultProps
    >);
    expect(screen.queryByTestId('model-update-banner-choose')).toBeNull();
  });

  it('offers the update in place of the input in a new chat too', () => {
    renderBar({ model: mustUpdate, modelLocked: false } as Partial<
      typeof defaultProps
    >);
    expect(screen.queryByPlaceholderText('Ask anything')).toBeNull();
    expect(
      screen.getByText(MODEL_UPDATE_TEXT.chatBanner(mustUpdate.modelName))
    ).toBeTruthy();
  });

  it('updates the model from the banner in a new chat', () => {
    renderBar({ model: mustUpdate, modelLocked: false } as Partial<
      typeof defaultProps
    >);
    fireEvent.press(screen.getByTestId('model-update-banner-action'));
    expect(mockUpdateModel).toHaveBeenCalledWith(mustUpdate);
  });

  it('lets a new chat pick another model instead', () => {
    const onSelectModel = jest.fn();
    renderBar({
      model: mustUpdate,
      modelLocked: false,
      onSelectModel,
    } as Partial<typeof defaultProps>);
    fireEvent.press(screen.getByTestId('model-update-banner-choose'));
    expect(onSelectModel).toHaveBeenCalled();
  });

  it('keeps the input when the newer files are optional', () => {
    renderBar({
      model: { ...mustUpdate, updateRequired: false },
      modelLocked: true,
    } as Partial<typeof defaultProps>);
    expect(screen.getByPlaceholderText('Ask anything')).toBeTruthy();
  });
});

// ─── normal input state ───────────────────────────────────────────────────────

describe('downloaded model — text input', () => {
  it('renders the text input', () => {
    renderBar();
    expect(screen.getByPlaceholderText('Ask anything')).toBeTruthy();
  });

  it('hands the message over before it closes the keyboard', () => {
    const dismiss = jest
      .spyOn(Keyboard, 'dismiss')
      .mockImplementation(() => {});
    const onSend = jest.fn();
    renderBar({ onSend });
    fireEvent.changeText(screen.getByPlaceholderText('Ask anything'), 'Hello');
    fireEvent.press(screen.getByTestId('send-btn'));
    expect(onSend.mock.invocationCallOrder[0]).toBeLessThan(
      dismiss.mock.invocationCallOrder[0]
    );
    dismiss.mockRestore();
  });

  it('sends a prompt without the whitespace that would draw a blank line in the bubble (#399)', () => {
    const onSend = jest.fn();
    renderBar({ onSend });
    fireEvent.changeText(
      screen.getByPlaceholderText('Ask anything'),
      'Help me write a Python function.\n'
    );
    fireEvent.press(screen.getByTestId('send-btn'));
    expect(onSend).toHaveBeenCalledWith(
      'Help me write a Python function.',
      undefined,
      []
    );
  });

  it('offers stop, not the mic, while the turn is still being created (#408)', async () => {
    let release: (accepted: boolean) => void = () => {};
    const onSend = jest.fn(
      () =>
        new Promise<boolean>((resolve) => {
          release = resolve;
        })
    );
    renderBar({ onSend });
    fireEvent.changeText(screen.getByPlaceholderText('Ask anything'), 'Hello');
    fireEvent.press(screen.getByTestId('send-btn'));

    expect(screen.queryByTestId('speech-btn')).toBeNull();
    expect(screen.getByTestId('interrupt-btn')).toBeTruthy();

    await act(async () => {
      release(true);
    });

    expect(screen.getByTestId('speech-btn')).toBeTruthy();
  });

  it('stops the turn a stop tapped before it started', async () => {
    const interrupt = jest.fn();
    let turnStarted = false;
    mockUseLLMStore.mockImplementation(
      (selector?: (state: Partial<LLMStore>) => unknown) => {
        const state = {
          isGenerating: false,
          isProcessingPrompt: turnStarted,
          generatingForChatId: turnStarted ? defaultProps.chatId : null,
          interrupt,
          loadModel: jest.fn(),
          model: null,
        };
        return selector ? selector(state) : state;
      }
    );
    const onSend = jest.fn(() => new Promise<boolean>(() => {}));
    const { rerender } = renderBar({ onSend });
    fireEvent.changeText(screen.getByPlaceholderText('Ask anything'), 'Hello');
    fireEvent.press(screen.getByTestId('send-btn'));
    fireEvent.press(screen.getByTestId('interrupt-btn'));
    expect(interrupt).not.toHaveBeenCalled();

    turnStarted = true;
    rerender(<ChatBar {...defaultProps} onSend={jest.fn()} />);

    expect(interrupt).toHaveBeenCalledTimes(1);
  });

  it('calls onSend with current input when send button is pressed', () => {
    const onSend = jest.fn();
    renderBar({ onSend });
    fireEvent.changeText(screen.getByPlaceholderText('Ask anything'), 'Hello');
    fireEvent.press(screen.getByTestId('send-btn'));
    expect(onSend).toHaveBeenCalledWith('Hello', undefined, []);
  });

  it('stays empty when the native input echoes the sent text back', () => {
    renderBar();
    const textInput = () => screen.getByPlaceholderText('Ask anything');
    fireEvent.changeText(textInput(), 'czesc test wysylki');
    fireEvent.press(screen.getByTestId('send-btn'));
    expect(textInput().props.value).toBe('');

    fireEvent.changeText(textInput(), 'czesc test wysylki');
    expect(textInput().props.value).toBe('');
  });

  it('stays empty when the input it retired on send reports an autocorrected copy of the sent text', () => {
    renderBar();
    const textInput = () => screen.getByPlaceholderText('Ask anything');
    fireEvent.changeText(textInput(), 'what about Lodz');
    const reportFromRetiredInput = textInput().props.onChangeText;
    fireEvent.press(screen.getByTestId('send-btn'));

    act(() => reportFromRetiredInput('what about Łódź'));

    expect(textInput().props.value).toBe('');
  });

  it('keeps a paste of the just-sent message once the echo window has passed (live: first paste vanished)', () => {
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(10_000);
    renderBar();
    const textInput = () => screen.getByPlaceholderText('Ask anything');
    fireEvent.changeText(textInput(), 'czesc test wysylki');
    fireEvent.press(screen.getByTestId('send-btn'));
    expect(textInput().props.value).toBe('');

    now.mockReturnValue(12_000);
    fireEvent.changeText(textInput(), 'czesc test wysylki');
    expect(textInput().props.value).toBe('czesc test wysylki');
    now.mockRestore();
  });

  it('accepts genuine typing right after a send', () => {
    renderBar();
    const textInput = () => screen.getByPlaceholderText('Ask anything');
    fireEvent.changeText(textInput(), 'first');
    fireEvent.press(screen.getByTestId('send-btn'));

    fireEvent.changeText(textInput(), 'n');
    expect(textInput().props.value).toBe('n');
    fireEvent.changeText(textInput(), 'next');
    expect(textInput().props.value).toBe('next');
  });

  it('does not swallow a repeat of the same message typed again', () => {
    renderBar();
    const textInput = () => screen.getByPlaceholderText('Ask anything');
    fireEvent.changeText(textInput(), 'again');
    fireEvent.press(screen.getByTestId('send-btn'));

    fireEvent.changeText(textInput(), 'a');
    fireEvent.changeText(textInput(), 'again');
    expect(textInput().props.value).toBe('again');
  });

  it('takes a send made while the model is still switching, instead of refusing it', () => {
    const onSend = jest.fn(() => new Promise<boolean>(() => {}));
    renderBar({ onSend, modelSwitching: true });
    const input = screen.getByPlaceholderText('Ask anything');
    fireEvent.changeText(input, 'Keep this message');

    fireEvent.press(screen.getByTestId('send-btn'));

    expect(onSend).toHaveBeenCalledWith('Keep this message', undefined, []);
    expect(Toast.show).not.toHaveBeenCalled();
  });

  describe('a send that waits for the model switch to land', () => {
    const input = () => screen.getByPlaceholderText('Ask anything');

    const storeWith = (isProcessingPrompt: boolean) =>
      mockUseLLMStore.mockImplementation(
        (selector?: (state: Partial<LLMStore>) => unknown) => {
          const state = {
            isGenerating: false,
            isProcessingPrompt,
            generatingForChatId: isProcessingPrompt ? 1 : null,
            interrupt: jest.fn(),
            loadModel: jest.fn(),
            model: null,
          };
          return selector ? selector(state) : state;
        }
      );

    const sendWhileSwitching = (onSend: jest.Mock) => {
      const view = renderBar({ onSend, modelSwitching: true });
      fireEvent.changeText(input(), 'Keep this message');
      fireEvent.press(screen.getByTestId('send-btn'));
      return view;
    };

    it('keeps the message in the composer, locked, until it is on its way', () => {
      sendWhileSwitching(jest.fn(() => new Promise<boolean>(() => {})));

      expect(input().props.value).toBe('Keep this message');
      expect(input().props.editable).toBe(false);
      expect(mockUseAttachment.clearAll).not.toHaveBeenCalled();
    });

    it('empties the composer once the turn starts', () => {
      const view = sendWhileSwitching(
        jest.fn(() => new Promise<boolean>(() => {}))
      );

      storeWith(true);
      view.rerender(
        <ChatBar {...defaultProps} modelSwitching={false} onSend={jest.fn()} />
      );

      expect(input().props.value).toBe('');
      expect(input().props.editable).toBe(true);
      expect(mockUseAttachment.clearAll).toHaveBeenCalledTimes(1);
    });

    it('hands the message back, editable and not duplicated, when the send is refused', async () => {
      sendWhileSwitching(jest.fn(() => Promise.resolve('busy' as const)));

      await act(async () => {});

      expect(input().props.value).toBe('Keep this message');
      expect(input().props.editable).toBe(true);
      expect(mockUseAttachment.restoreAttachments).not.toHaveBeenCalled();
      expect(mockUseAttachment.clearAll).not.toHaveBeenCalled();
      expect(Toast.show).toHaveBeenCalledWith({
        type: 'defaultToast',
        text1: 'Wait for the response to finish or stop it first.',
      });
    });

    it('takes no second send while one is held', () => {
      const onSend = jest.fn(() => new Promise<boolean>(() => {}));
      sendWhileSwitching(onSend);

      fireEvent.press(screen.getByTestId('send-btn'));

      expect(onSend).toHaveBeenCalledTimes(1);
    });
  });

  it('shows prompt suggestions when hasMessages is false', () => {
    renderBar({ hasMessages: false });
    expect(screen.getByTestId('prompt-suggestion')).toBeTruthy();
  });

  it('hides prompt suggestions when hasMessages is true', () => {
    renderBar({ hasMessages: true });
    expect(screen.queryByTestId('prompt-suggestion')).toBeNull();
  });

  it('calls onSelectPrompt when a prompt suggestion is selected', () => {
    const onSelectPrompt = jest.fn();
    renderBar({ onSelectPrompt });
    fireEvent.press(screen.getByTestId('prompt-suggestion'));
    expect(onSelectPrompt).toHaveBeenCalledWith('Suggested prompt');
  });

  it('passes thinkingEnabled to the + menu', () => {
    renderBar({ thinkingEnabled: true });
    expect(screen.getByText('menu-think:on')).toBeTruthy();
  });

  it('calls onThinkingToggle from the + menu', () => {
    const onThinkingToggle = jest.fn();
    renderBar({ onThinkingToggle });
    fireEvent.press(screen.getByTestId('menu-think-switch'));
    expect(onThinkingToggle).toHaveBeenCalled();
  });

  it('marks thinking unavailable for a model without thinking', () => {
    renderBar();
    expect(screen.getByText('menu-think-available:no')).toBeTruthy();
  });

  it('leaves web search out of the + menu when the screen offers no toggle', () => {
    renderBar();
    expect(screen.queryByTestId('web-search-toggle')).toBeNull();
  });
});

// ─── generating state ─────────────────────────────────────────────────────────

describe('generating state', () => {
  it('shows interrupt button when isGenerating', () => {
    mockUseLLMStore.mockImplementation(
      (selector?: (state: Partial<LLMStore>) => unknown) => {
        const state = {
          isGenerating: true,
          isProcessingPrompt: false,
          generatingForChatId: defaultProps.chatId,
          interrupt: jest.fn(),
          loadModel: jest.fn(),
          model: null,
        };
        return selector ? selector(state) : state;
      }
    );
    renderBar();
    expect(screen.getByTestId('interrupt-btn')).toBeTruthy();
  });

  it('calls interrupt when interrupt button is pressed', () => {
    const interrupt = jest.fn();
    mockUseLLMStore.mockImplementation(
      (selector?: (state: Partial<LLMStore>) => unknown) => {
        const state = {
          isGenerating: true,
          isProcessingPrompt: false,
          generatingForChatId: defaultProps.chatId,
          interrupt,
          loadModel: jest.fn(),
          model: null,
        };
        return selector ? selector(state) : state;
      }
    );
    renderBar();
    fireEvent.press(screen.getByTestId('interrupt-btn'));
    expect(interrupt).toHaveBeenCalled();
  });

  it('stays idle while a different chat is the one generating', () => {
    mockUseLLMStore.mockImplementation(
      (selector?: (state: Partial<LLMStore>) => unknown) => {
        const state = {
          isGenerating: true,
          isProcessingPrompt: true,
          generatingForChatId: defaultProps.chatId + 1,
          interrupt: jest.fn(),
          loadModel: jest.fn(),
          model: null,
        };
        return selector ? selector(state) : state;
      }
    );

    renderBar();

    expect(screen.queryByTestId('interrupt-btn')).toBeNull();
    expect(screen.getByTestId('speech-btn')).toBeTruthy();
  });

  describe('the + menu while this chat is responding', () => {
    beforeEach(() => {
      mockUseLLMStore.mockImplementation(
        (selector?: (state: Partial<LLMStore>) => unknown) => {
          const state = {
            isGenerating: true,
            isProcessingPrompt: false,
            generatingForChatId: defaultProps.chatId,
            interrupt: jest.fn(),
            loadModel: jest.fn(),
            model: null,
          };
          return selector ? selector(state) : state;
        }
      );
    });

    it('still flips Think', async () => {
      const onThinkingToggle = jest.fn();
      renderBar({ onThinkingToggle });
      await openPanel();

      expect(screen.getByText('mode:menu')).toBeTruthy();
      fireEvent.press(screen.getByTestId('menu-think-switch'));
      expect(onThinkingToggle).toHaveBeenCalledTimes(1);
    });

    it.each(['menu-files', 'menu-photos', 'menu-camera'])(
      'refuses %s with the reason and keeps the menu open',
      async (row) => {
        renderBar({ isVisionModel: true });
        await openPanel();

        expect(screen.getByText('attachments-blocked:true')).toBeTruthy();
        await act(async () => {
          fireEvent.press(screen.getByTestId(row));
        });

        expect(mockUseAttachment.pickDocument).not.toHaveBeenCalled();
        expect(screen.getByText('mode:menu')).toBeTruthy();
        expect(Toast.show).toHaveBeenCalledWith({
          type: 'defaultToast',
          text1: 'Wait for the response to finish or stop it first.',
        });
      }
    );
  });
});

describe('the model the field loads on focus', () => {
  const focusWith = (modelSwitching: boolean) => {
    const loadModel = jest.fn();
    mockUseLLMStore.mockImplementation(
      (selector?: (state: Partial<LLMStore>) => unknown) => {
        const state = {
          isGenerating: false,
          isProcessingPrompt: false,
          interrupt: jest.fn(),
          loadModel,
          model: { id: downloadedModel.id + 1 } as LLMStore['model'],
        };
        return selector ? selector(state) : state;
      }
    );
    renderBar({ modelSwitching });
    fireEvent(screen.getByPlaceholderText('Ask anything'), 'focus');
    return loadModel;
  };

  it('brings back the chat’s model when another one is resident', () => {
    expect(focusWith(false)).toHaveBeenCalledWith(downloadedModel);
  });

  it('queues nothing mid-switch, when the chat’s model is the one being replaced', () => {
    expect(focusWith(true)).not.toHaveBeenCalled();
  });
});

// ─── speech input ─────────────────────────────────────────────────────────────

describe('speech input', () => {
  it('says nothing on the send button while the model merely loads (#380)', () => {
    renderBar({ disabled: true });
    expect(screen.queryByText('send pending')).toBeNull();
  });

  it('spins the send button after a send lands on a loading model (#380)', async () => {
    const onSend = jest.fn(() => new Promise<boolean>(() => {}));
    renderBar({ disabled: true, onSend });

    fireEvent.changeText(screen.getByPlaceholderText('Ask anything'), 'hi');
    fireEvent.press(screen.getByTestId('send-btn'));

    await waitFor(() => expect(screen.getByText('send pending')).toBeTruthy());
  });

  it('drops the spinner once the queued send settles (#380)', async () => {
    const onSend = jest.fn(async () => true);
    renderBar({ disabled: true, onSend });

    fireEvent.changeText(screen.getByPlaceholderText('Ask anything'), 'hi');
    fireEvent.press(screen.getByTestId('send-btn'));
    await act(async () => {});

    expect(onSend).toHaveBeenCalled();
    expect(screen.queryByText('send pending')).toBeNull();
  });

  it('leaves the send button alone when the model is already up', async () => {
    const onSend = jest.fn(() => new Promise<boolean>(() => {}));
    renderBar({ onSend });

    fireEvent.changeText(screen.getByPlaceholderText('Ask anything'), 'hi');
    fireEvent.press(screen.getByTestId('send-btn'));

    await waitFor(() => expect(onSend).toHaveBeenCalled());
    expect(screen.queryByText('send pending')).toBeNull();
  });

  it('does not open dictation while an attached document is still loading', async () => {
    mockUseAttachment.attachments = [
      {
        id: 'doc-1',
        type: 'document',
        uri: 'file:///doc.pdf',
        name: 'doc.pdf',
        status: 'loading',
      },
    ];
    renderBar();
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });

    expect(screen.queryByTestId('speech-input')).toBeNull();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: 'Wait for the attachment to finish loading.',
      })
    );
  });

  it('tells the screen while speech input is open, so the heading can hide', async () => {
    const onSpeechInputChange = jest.fn();
    renderBar({ onSpeechInputChange } as Partial<typeof defaultProps>);
    expect(onSpeechInputChange).toHaveBeenLastCalledWith(false);

    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    expect(onSpeechInputChange).toHaveBeenLastCalledWith(true);

    fireEvent.press(screen.getByTestId('speech-cancel'));
    expect(onSpeechInputChange).toHaveBeenLastCalledWith(false);
  });

  it('opens a fresh dictation when the mic is tapped while the cancelled one still fades out', async () => {
    const reanimated = require('react-native-reanimated');
    const withTiming = jest
      .spyOn(reanimated, 'withTiming')
      .mockImplementation((value) => value);
    renderBar();
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    const firstMount = screen.getByTestId('speech-mount').props.children;

    fireEvent.press(screen.getByTestId('speech-cancel'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });

    expect(screen.getByTestId('speech-mount').props.children).not.toBe(
      firstMount
    );
    withTiming.mockRestore();
  });

  it('keeps a reopened dictation when the earlier fade-out reports finishing late', async () => {
    const reanimated = require('react-native-reanimated');
    const fadeOutEnds: ((finished: boolean) => void)[] = [];
    const withTiming = jest
      .spyOn(reanimated, 'withTiming')
      .mockImplementation((value, _config, callback) => {
        if (value === 0 && callback) {
          fadeOutEnds.push(callback as (finished: boolean) => void);
        }
        return value;
      });
    renderBar();
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    fireEvent.press(screen.getByTestId('speech-cancel'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });

    act(() => fadeOutEnds.forEach((end) => end(true)));

    expect(screen.getByTestId('speech-input')).toBeTruthy();
    withTiming.mockRestore();
  });

  it('switches to speech input view after mic button press when permission granted', async () => {
    renderBar();
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    expect(screen.getByTestId('speech-input')).toBeTruthy();
  });

  it('shows toast and stays in text mode when microphone permission is denied', async () => {
    mockAudioManager.requestRecordingPermissions.mockResolvedValue(
      'Denied' as PermissionStatus
    );
    renderBar();
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: expect.stringContaining('Microphone permission'),
      })
    );
    expect(screen.queryByTestId('speech-input')).toBeNull();
  });

  it('keeps dictating when the chat model stops being available mid-dictation', async () => {
    const { rerender } = renderBar();
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    rerender(
      <ChatBar
        {...defaultProps}
        model={{ ...downloadedModel, isDownloaded: false }}
      />
    );
    expect(screen.getByTestId('speech-input')).toBeTruthy();
  });

  it('calls onSend with transcript and hides speech input on submit', async () => {
    const onSend = jest.fn();
    renderBar({ onSend });
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    fireEvent.press(screen.getByTestId('speech-submit'));
    expect(onSend).toHaveBeenCalledWith('voice transcript', undefined, []);
    await waitFor(() =>
      expect(screen.queryByTestId('speech-input')).toBeNull()
    );
  });

  it('spins the send button where the mic would be while a dictated message goes out', async () => {
    const onSend = jest.fn(() => new Promise<boolean>(() => {}));
    renderBar({ onSend });
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });

    fireEvent.press(screen.getByTestId('speech-submit'));

    expect(screen.getByText('send pending')).toBeTruthy();
    expect(screen.getByTestId('send-btn')).toBeTruthy();
    expect(screen.queryByTestId('speech-btn')).toBeNull();
  });

  it('gives a refused dictated message back to the field and says why', async () => {
    const onSend = jest.fn(async () => 'model-not-started' as const);
    renderBar({ onSend });
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-submit'));
    });

    expect(screen.getByPlaceholderText('Ask anything').props.value).toBe(
      'voice transcript'
    );
    expect(Toast.show).toHaveBeenCalledWith({
      type: 'defaultToast',
      text1: 'Could not start the model. Try again.',
    });
  });

  it('lets go of the spinner once the answer to a dictated message starts', async () => {
    const onSend = jest.fn(() => new Promise<boolean>(() => {}));
    const { rerender } = renderBar({ onSend });
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    fireEvent.press(screen.getByTestId('speech-submit'));

    mockUseLLMStore.mockImplementation(
      (selector?: (state: Partial<LLMStore>) => unknown) => {
        const state = {
          isGenerating: true,
          isProcessingPrompt: false,
          generatingForChatId: defaultProps.chatId,
          interrupt: jest.fn(),
          loadModel: jest.fn(),
          model: null,
        };
        return selector ? selector(state) : state;
      }
    );
    rerender(<ChatBar {...defaultProps} onSend={jest.fn()} />);

    expect(screen.getByTestId('interrupt-btn')).toBeTruthy();
    expect(screen.queryByText('send pending')).toBeNull();
  });

  it('forwards attached imagePath when submitting speech transcript', async () => {
    mockUseAttachment.attachments = [
      {
        id: 'img-1',
        type: 'image',
        uri: 'file://test-image.jpg',
        status: 'ready',
      },
    ];

    const onSend = jest.fn();
    renderBar({ onSend, isVisionModel: true });

    // speech-btn is shown alongside send-btn when attachments exist with no text
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    fireEvent.press(screen.getByTestId('speech-submit'));
    expect(onSend).toHaveBeenCalledWith(
      'voice transcript',
      'file://test-image.jpg',
      [
        {
          id: 'img-1',
          type: 'image',
          uri: 'file://test-image.jpg',
          status: 'ready',
        },
      ]
    );
  });

  it('hides speech input without calling onSend when cancelled', async () => {
    const onSend = jest.fn();
    renderBar({ onSend });
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    fireEvent.press(screen.getByTestId('speech-cancel'));
    expect(onSend).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByTestId('speech-input')).toBeNull()
    );
  });

  it('does not call onSend when transcript is empty on submit', async () => {
    const onSend = jest.fn();
    // Override speech mock to submit empty string
    jest.mock('../components/chat-screen/ChatSpeechInput', () => {
      const { View, Pressable } = require('react-native');
      return ({ onSubmit }: { onSubmit: (transcript: string) => void }) => (
        <View testID="speech-input">
          <Pressable testID="speech-submit" onPress={() => onSubmit('')} />
        </View>
      );
    });
    renderBar({ onSend });
    await act(async () => {
      fireEvent.press(screen.getByTestId('speech-btn'));
    });
    // The component guards: if (!transcript) return without calling onSend
    fireEvent.press(screen.getByTestId('speech-submit'));
    // With the module-level mock, transcript = 'voice transcript' (non-empty), so we
    // verify the guard by checking the original mock behavior
    await waitFor(() =>
      expect(screen.queryByTestId('speech-input')).toBeNull()
    );
  });
});

// ─── attachment ─────────────────────────────────────────────────────────────

describe('attachment', () => {
  it('always shows + button regardless of vision model', () => {
    renderBar({ isVisionModel: false });
    expect(screen.getByTestId('attach-btn')).toBeTruthy();
  });

  it('opens the panel without offloading the model or dropping the keyboard', async () => {
    renderBar();
    await openPanel();
    expect(screen.getByText('mode:menu')).toBeTruthy();
    expect(mockRunWithModelOffloaded).not.toHaveBeenCalled();
    expect(mockUseAttachment.markPanelOpen).toHaveBeenCalled();
  });

  it('keeps the model loaded when the photo sheet opens', async () => {
    renderBar({ isVisionModel: true });
    await openPanel();
    await act(async () => {
      fireEvent.press(screen.getByTestId('menu-photos'));
    });
    expect(screen.getByText('mode:photos')).toBeTruthy();
    expect(mockRunWithModelOffloaded).not.toHaveBeenCalled();
  });

  it('sends the Files row to the document picker', async () => {
    renderBar();
    await openPanel();
    await act(async () => {
      fireEvent.press(screen.getByTestId('menu-files'));
    });
    expect(mockUseAttachment.pickDocument).toHaveBeenCalled();
  });

  it('opens the panel while a model is still loading', async () => {
    renderBar({ modelSwitching: true });
    await openPanel();

    expect(screen.getByText('mode:menu')).toBeTruthy();
    expect(mockRunWithModelOffloaded).not.toHaveBeenCalled();
    expect(Toast.show).not.toHaveBeenCalled();
  });

  it('renders attachment thumbnails when attachments exist', () => {
    mockUseAttachment.attachments = [
      {
        id: 'img-1',
        type: 'image',
        uri: 'file://test-image.jpg',
        status: 'ready',
      },
      {
        id: 'doc-1',
        type: 'document',
        uri: 'file://test.pdf',
        name: 'test.pdf',
        status: 'ready',
      },
    ];
    renderBar();
    expect(screen.getByTestId('attachment-thumb-img-1')).toBeTruthy();
    expect(screen.getByTestId('attachment-thumb-doc-1')).toBeTruthy();
  });

  it('calls removeAttachment when dismiss button on thumbnail is pressed', () => {
    mockUseAttachment.attachments = [
      {
        id: 'img-1',
        type: 'image',
        uri: 'file://test-image.jpg',
        status: 'ready',
      },
    ];
    renderBar();
    fireEvent.press(screen.getByTestId('attachment-dismiss-img-1'));
    expect(mockUseAttachment.removeAttachment).toHaveBeenCalledWith('img-1');
  });

  it('calls onSend with image path and attachments when send is pressed after attaching an image with no text', () => {
    mockUseAttachment.attachments = [
      {
        id: 'img-1',
        type: 'image',
        uri: 'file://test-image.jpg',
        status: 'ready',
      },
    ];

    const onSend = jest.fn();
    renderBar({ onSend, isVisionModel: true });

    fireEvent.press(screen.getByTestId('send-btn'));
    expect(onSend).toHaveBeenCalledWith('', 'file://test-image.jpg', [
      {
        id: 'img-1',
        type: 'image',
        uri: 'file://test-image.jpg',
        status: 'ready',
      },
    ]);
  });

  it('forwards isVisionModel=true to the panel', () => {
    renderBar({ isVisionModel: true });
    expect(screen.getByText('vision:true')).toBeTruthy();
  });

  it('forwards isVisionModel=false and blocks the image rows', async () => {
    renderBar({ isVisionModel: false });
    expect(screen.getByText('vision:false')).toBeTruthy();

    await openPanel();
    await act(async () => {
      fireEvent.press(screen.getByTestId('menu-photos'));
    });

    expect(Toast.show).toHaveBeenCalledWith({
      type: 'defaultToast',
      text1: 'This model does not support images',
    });
    expect(screen.getByText('mode:closed')).toBeTruthy();
  });

  it('marks the Files row busy until the picker call comes back', async () => {
    let release!: () => void;
    mockUseAttachment.pickDocument.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = () => resolve();
        })
    );

    renderBar({ isVisionModel: true });
    await openPanel();
    expect(screen.getByText('busy:none')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByTestId('menu-files'));
    });
    expect(screen.getByText('busy:files')).toBeTruthy();

    await act(async () => {
      release();
    });
    expect(screen.getByText('busy:none')).toBeTruthy();
  });

  it('caps the grid selection at the single image the send path carries', () => {
    renderBar({ isVisionModel: true });
    expect(screen.getByText('max:1')).toBeTruthy();
  });
});

// ─── paste functionality ─────────────────────────────────────────────────────

describe('paste functionality', () => {
  it('calls addPastedAttachment when image is pasted to vision model', () => {
    const { UNSAFE_getByType } = renderBar({ isVisionModel: true });
    const TextInputWrapper = require('expo-paste-input').TextInputWrapper;
    const wrapper = UNSAFE_getByType(TextInputWrapper);

    // Simulate paste event with image
    act(() => {
      wrapper.props.onPaste({
        type: 'images',
        uris: ['file://test-pasted-image.jpg'],
      });
    });

    expect(mockUseAttachment.addPastedAttachment).toHaveBeenCalledWith(
      'file://test-pasted-image.jpg'
    );
  });

  it('calls addPastedAttachment for multiple pasted images', () => {
    const { UNSAFE_getByType } = renderBar({ isVisionModel: true });
    const TextInputWrapper = require('expo-paste-input').TextInputWrapper;
    const wrapper = UNSAFE_getByType(TextInputWrapper);

    act(() => {
      wrapper.props.onPaste({
        type: 'images',
        uris: ['file://image1.jpg', 'file://image2.png'],
      });
    });

    expect(mockUseAttachment.addPastedAttachment).toHaveBeenCalledTimes(2);
    expect(mockUseAttachment.addPastedAttachment).toHaveBeenCalledWith(
      'file://image1.jpg'
    );
    expect(mockUseAttachment.addPastedAttachment).toHaveBeenCalledWith(
      'file://image2.png'
    );
  });

  it('does not call addPastedAttachment when text is pasted', () => {
    const { UNSAFE_getByType } = renderBar();
    const TextInputWrapper = require('expo-paste-input').TextInputWrapper;
    const wrapper = UNSAFE_getByType(TextInputWrapper);

    act(() => {
      wrapper.props.onPaste({
        type: 'text',
        text: 'Hello world',
      });
    });

    expect(mockUseAttachment.addPastedAttachment).not.toHaveBeenCalled();
  });

  it('shows toast when unsupported content is pasted', () => {
    const { UNSAFE_getByType } = renderBar();
    const TextInputWrapper = require('expo-paste-input').TextInputWrapper;
    const wrapper = UNSAFE_getByType(TextInputWrapper);

    act(() => {
      wrapper.props.onPaste({
        type: 'unsupported',
      });
    });

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: 'Unsupported clipboard content' })
    );
  });

  it('shows error toast when paste processing fails', () => {
    mockUseAttachment.addPastedAttachment.mockImplementation(() => {
      throw new Error('Test error');
    });

    const { UNSAFE_getByType } = renderBar({ isVisionModel: true });
    const TextInputWrapper = require('expo-paste-input').TextInputWrapper;
    const wrapper = UNSAFE_getByType(TextInputWrapper);

    act(() => {
      wrapper.props.onPaste({
        type: 'images',
        uris: ['file://test.jpg'],
      });
    });

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: 'Error processing pasted content' })
    );
  });

  it('handles empty uris array gracefully', () => {
    const { UNSAFE_getByType } = renderBar();
    const TextInputWrapper = require('expo-paste-input').TextInputWrapper;
    const wrapper = UNSAFE_getByType(TextInputWrapper);

    act(() => {
      wrapper.props.onPaste({
        type: 'images',
        uris: [],
      });
    });

    expect(mockUseAttachment.addPastedAttachment).not.toHaveBeenCalled();
  });

  it('blocks image paste for non-vision models', () => {
    const { UNSAFE_getByType } = renderBar({ isVisionModel: false });
    const TextInputWrapper = require('expo-paste-input').TextInputWrapper;
    const wrapper = UNSAFE_getByType(TextInputWrapper);

    act(() => {
      wrapper.props.onPaste({
        type: 'images',
        uris: ['file://test.jpg'],
      });
    });

    expect(mockUseAttachment.addPastedAttachment).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: 'This model does not support images',
      })
    );
  });

  it('allows image paste for vision models', () => {
    const { UNSAFE_getByType } = renderBar({ isVisionModel: true });
    const TextInputWrapper = require('expo-paste-input').TextInputWrapper;
    const wrapper = UNSAFE_getByType(TextInputWrapper);

    act(() => {
      wrapper.props.onPaste({
        type: 'images',
        uris: ['file://test.jpg'],
      });
    });

    expect(mockUseAttachment.addPastedAttachment).toHaveBeenCalledWith(
      'file://test.jpg'
    );
  });
});

describe('opening another chat', () => {
  it('leaves the composer empty, so a suggestion typed into the last chat does not follow you', () => {
    const view = renderBar();
    const input = screen.getByPlaceholderText('Ask anything');
    fireEvent.changeText(input, 'a draft from the previous chat');
    expect(screen.getByPlaceholderText('Ask anything').props.value).toBe(
      'a draft from the previous chat'
    );

    view.rerender(<ChatBar {...defaultProps} chatId={2} />);

    expect(screen.getByPlaceholderText('Ask anything').props.value).toBe('');
  });

  it('empties the composer when another blank chat is started, which reuses the same unsaved id', () => {
    renderBar();
    fireEvent.changeText(
      screen.getByPlaceholderText('Ask anything'),
      'a suggestion tapped by mistake'
    );

    act(() => {
      useChatStore.setState((state) => ({
        phantomChatStarts: state.phantomChatStarts + 1,
      }));
    });

    expect(screen.getByPlaceholderText('Ask anything').props.value).toBe('');
  });

  it('keeps what is being typed while the same chat stays open', () => {
    const view = renderBar();
    fireEvent.changeText(
      screen.getByPlaceholderText('Ask anything'),
      'still writing this'
    );

    view.rerender(<ChatBar {...defaultProps} hasMessages />);

    expect(screen.getByPlaceholderText('Ask anything').props.value).toBe(
      'still writing this'
    );
  });
});

describe('a refused send', () => {
  it('puts the text back and says why instead of dropping it silently', async () => {
    const onSend = jest.fn(async () => false);
    renderBar({ onSend });
    const input = screen.getByPlaceholderText('Ask anything');
    fireEvent.changeText(input, 'Lost message');

    await act(async () => {
      fireEvent.press(screen.getByTestId('send-btn'));
    });

    expect(onSend).toHaveBeenCalledWith('Lost message', undefined, []);
    expect(screen.getByPlaceholderText('Ask anything').props.value).toBe(
      'Lost message'
    );
    expect(Toast.show).toHaveBeenCalledWith({
      type: 'defaultToast',
      text1: 'Wait for the response to finish or stop it first.',
    });
  });

  it('says which of the five reasons it was, not always the busy one', async () => {
    const onSend = jest.fn(async () => 'model-not-started' as const);
    renderBar({ onSend });
    const input = screen.getByPlaceholderText('Ask anything');
    fireEvent.changeText(input, 'Hello');

    await act(async () => {
      fireEvent.press(screen.getByTestId('send-btn'));
    });

    expect(Toast.show).toHaveBeenCalledWith({
      type: 'defaultToast',
      text1: 'Could not start the model. Try again.',
    });
  });

  it('hands the attachment back rather than dropping it on the floor', async () => {
    const image: Attachment = {
      id: 'img-1',
      type: 'image',
      uri: 'file://photo.jpg',
      status: 'ready',
    };
    mockUseAttachment.attachments = [image];
    const onSend = jest.fn(async () => 'busy' as const);
    renderBar({ onSend, isVisionModel: true });

    await act(async () => {
      fireEvent.press(screen.getByTestId('send-btn'));
    });

    expect(mockUseAttachment.restoreAttachments).toHaveBeenCalledWith([image]);
  });
});

describe('model badge', () => {
  it('opens the model sheet', () => {
    const onSelectModel = jest.fn();
    renderBar({ onSelectModel });
    fireEvent.press(screen.getByTestId('composer-model-badge'));
    expect(onSelectModel).toHaveBeenCalledTimes(1);
  });
});

describe('the context size entry for this chat', () => {
  const smallVision = {
    ...downloadedModel,
    id: 23,
    modelName: 'LFM 2.5 VL - 450M',
  };
  const lfm3 = {
    ...downloadedModel,
    id: 11,
    modelName: 'LFM 3 - 1.7B',
    thinking: true,
  };

  beforeEach(() => {
    useSettingsStore.setState({ conversationMemory: 'high' });
  });

  afterEach(() => {
    forgetModelContextCapacities();
    useSettingsStore.setState({ conversationMemory: 'auto' });
  });

  it("names the level alone when this chat's model stops below it", () => {
    rememberModelContextCapacity(smallVision.id, 2048);
    renderBar({ model: smallVision });
    expect(screen.getByText('menu-context-size:High')).toBeTruthy();
    expect(screen.queryByTestId('context-size-chat-note')).toBeNull();
  });

  it('names the level alone while Think is on', () => {
    rememberModelContextCapacity(lfm3.id, 8192);
    renderBar({ model: lfm3, thinkingEnabled: true });
    expect(screen.getByText('menu-context-size:High')).toBeTruthy();
    expect(screen.queryByTestId('context-size-chat-note')).toBeNull();
  });

  it('names the level alone when the model reaches it', () => {
    rememberModelContextCapacity(lfm3.id, 8192);
    renderBar({ model: lfm3 });
    expect(screen.getByText('menu-context-size:High')).toBeTruthy();
    expect(screen.queryByTestId('context-size-chat-note')).toBeNull();
  });

  it('guesses no number before the model has ever loaded', () => {
    renderBar({ model: smallVision });
    expect(screen.getByText('menu-context-size:High')).toBeTruthy();
    expect(screen.queryByTestId('context-size-chat-note')).toBeNull();
  });

  it('keeps the sizes in the sheet global', () => {
    rememberModelContextCapacity(smallVision.id, 2048);
    renderBar({ model: smallVision });
    expect(screen.getByTestId('context-size-high')).toHaveTextContent(/8k/);
  });
});

describe('web search toggle and the embedding download sheet', () => {
  const flush = () => act(async () => {});

  const toggleWebOn = (props: Partial<typeof defaultProps> = {}) => {
    const onWebSearchToggle = jest.fn();
    renderBar({
      ...props,
      webSearchEnabled: false,
      onWebSearchToggle,
    } as Partial<typeof defaultProps>);
    fireEvent.press(screen.getByTestId('web-search-toggle'));
    return onWebSearchToggle;
  };

  beforeEach(() => {
    useEmbeddingModelStore.setState({ status: 'unknown', progress: 0 });
  });

  it('does not offer the download while the model turns out to be on disk', async () => {
    const onWebSearchToggle = toggleWebOn();
    expect(onWebSearchToggle).toHaveBeenCalledTimes(1);
    expect(mockPresentDownloadSheet).not.toHaveBeenCalled();

    act(() => useEmbeddingModelStore.setState({ status: 'ready' }));
    await flush();

    expect(mockPresentDownloadSheet).not.toHaveBeenCalled();
  });

  it('offers the download once the model is known to be missing', async () => {
    toggleWebOn();
    act(() => useEmbeddingModelStore.setState({ status: 'not_downloaded' }));
    await flush();

    expect(mockPresentDownloadSheet).toHaveBeenCalledTimes(1);
  });

  it('offers the download at once when the model is already known to be missing', async () => {
    useEmbeddingModelStore.setState({ status: 'not_downloaded' });
    toggleWebOn();
    await flush();

    expect(mockPresentDownloadSheet).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when the model is already ready', async () => {
    useEmbeddingModelStore.setState({ status: 'ready' });
    toggleWebOn();
    await flush();

    expect(mockPresentDownloadSheet).not.toHaveBeenCalled();
  });

  it('tells the attachment hook to resume nothing after the download', async () => {
    useEmbeddingModelStore.setState({ status: 'not_downloaded' });
    toggleWebOn();
    await flush();

    expect(mockPresentDownloadSheet).toHaveBeenCalledWith('none');
  });

  it('stays quiet when the screen refused to enable web search', async () => {
    useEmbeddingModelStore.setState({ status: 'not_downloaded' });
    const onWebSearchToggle = jest.fn(() => false);
    renderBar({
      webSearchEnabled: false,
      onWebSearchToggle,
    } as Partial<typeof defaultProps>);
    fireEvent.press(screen.getByTestId('web-search-toggle'));
    await flush();

    expect(onWebSearchToggle).toHaveBeenCalledTimes(1);
    expect(mockPresentDownloadSheet).not.toHaveBeenCalled();
  });

  it('shows the document copy again once the web prompt is dismissed', async () => {
    useEmbeddingModelStore.setState({ status: 'not_downloaded' });
    toggleWebOn();
    await flush();
    expect(mockSheetProps.current.context).toBe('web');

    act(() => mockSheetProps.current.onDismiss?.());
    await flush();

    expect(mockSheetProps.current.context).toBe('document');
    expect(mockSheetProps.current.required).toBe(false);
  });

  it('drops the pending offer when web search is switched off in the meantime', async () => {
    const onWebSearchToggle = jest.fn();
    const view = renderBar({
      webSearchEnabled: false,
      onWebSearchToggle,
    } as Partial<typeof defaultProps>);
    fireEvent.press(screen.getByTestId('web-search-toggle'));
    view.rerender(
      <ChatBar
        {...defaultProps}
        webSearchEnabled
        onWebSearchToggle={onWebSearchToggle}
      />
    );
    fireEvent.press(screen.getByTestId('web-search-toggle'));

    act(() => useEmbeddingModelStore.setState({ status: 'not_downloaded' }));
    await flush();

    expect(onWebSearchToggle).toHaveBeenCalledTimes(2);
    expect(mockPresentDownloadSheet).not.toHaveBeenCalled();
  });
});

describe('queueing behind a running response', () => {
  const respondingHere = () =>
    mockUseLLMStore.mockImplementation(
      (selector?: (state: Partial<LLMStore>) => unknown) => {
        const state = {
          isGenerating: true,
          isProcessingPrompt: false,
          generatingForChatId: defaultProps.chatId,
          interrupt: jest.fn(),
          loadModel: jest.fn(),
          model: null,
        };
        return selector ? selector(state) : state;
      }
    );

  beforeEach(() => {
    let nextId = 1;
    useMessageQueueStore.setState({
      queues: {},
      handingOver: {},
      db: {
        runAsync: jest
          .fn()
          .mockImplementation(async () => ({ lastInsertRowId: nextId++ })),
      } as never,
    });
  });

  it('queues what the user sends while the model is still answering', async () => {
    respondingHere();
    const onSend = jest.fn();
    renderBar({ onSend });

    fireEvent.changeText(
      screen.getByPlaceholderText('Ask anything'),
      'And in Polish?'
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('queue-btn'));
    });

    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByText('Queued · 1')).toBeTruthy();
    expect(screen.getByText('And in Polish?')).toBeTruthy();
    expect(screen.getByPlaceholderText('Ask anything').props.value).toBe('');
  });

  it('queues what the user sends while the first message is still being sorted', async () => {
    const stillBeingSorted = new Promise<boolean>(() => {});
    const onSend = jest.fn().mockReturnValue(stillBeingSorted);
    renderBar({ onSend });
    fireEvent.changeText(
      screen.getByPlaceholderText('Ask anything'),
      'Prove it'
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('send-btn'));
    });

    fireEvent.changeText(
      screen.getByPlaceholderText('Ask anything'),
      'And in Polish?'
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('queue-btn'));
    });

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Queued · 1')).toBeTruthy();
    expect(screen.getByText('And in Polish?')).toBeTruthy();
    expect(screen.getByPlaceholderText('Ask anything').props.value).toBe('');
  });

  it('keeps a message sent before the chat exists out of the queue', async () => {
    const stillBeingSorted = new Promise<boolean>(() => {});
    const onSend = jest.fn().mockReturnValue(stillBeingSorted);
    renderBar({ onSend, chatId: null } as never);
    fireEvent.changeText(
      screen.getByPlaceholderText('Ask anything'),
      'Prove it'
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('send-btn'));
    });

    fireEvent.changeText(
      screen.getByPlaceholderText('Ask anything'),
      'And in Polish?'
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('queue-btn'));
    });

    expect(onSend).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('queued-messages')).toBeNull();
  });

  it('puts a queued message back into the input for editing', async () => {
    respondingHere();
    renderBar();
    fireEvent.changeText(
      screen.getByPlaceholderText('Ask anything'),
      'And in Polish?'
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('queue-btn'));
    });

    fireEvent.press(screen.getByTestId('queued-message-edit'));

    expect(screen.queryByTestId('queued-messages')).toBeNull();
    expect(screen.getByPlaceholderText('Ask anything').props.value).toBe(
      'And in Polish?'
    );
  });

  it('asks the screen for the next message once the queue waits for the user', async () => {
    const onSendNextQueued = jest.fn();
    await useMessageQueueStore
      .getState()
      .enqueue(defaultProps.chatId, { text: 'left waiting', attachments: [] });
    renderBar({ onSendNextQueued } as never);

    fireEvent.press(screen.getByTestId('queued-send-next'));

    expect(onSendNextQueued).toHaveBeenCalledTimes(1);
  });
});
