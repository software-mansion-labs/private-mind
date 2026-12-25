import { renderHook } from '@testing-library/react-native';
import type { Chat } from '../database/chatRepository';
import type { Model } from '../database/modelRepository';
import { useQuestionsThatMayLeavePhone } from '../hooks/useQuestionsThatMayLeavePhone';
import { useAnsweringModelStore } from '../store/answeringModelStore';
import { useChatStore } from '../store/chatStore';
import { useLLMStore } from '../store/llmStore';
import { useModelStore } from '../store/modelStore';
import { useSettingsStore } from '../store/settingsStore';

const onPhone = { id: 1, modelPath: 'file:///models/small.pte' } as Model;
const onComputer = {
  id: 2,
  modelPath: 'hosted:http://192.168.1.20:11434/v1',
} as Model;
const chatWithDocument = { id: 7, enabledSources: [3] } as Chat;
const plainChat = { id: 8, enabledSources: [] as number[] } as Chat;

const openChat = (chat: Chat) => {
  useChatStore.setState({ chats: [chatWithDocument, plainChat] });
  useLLMStore.setState({ activeChatId: chat.id });
};

beforeEach(() => {
  useSettingsStore.setState(useSettingsStore.getInitialState());
  useModelStore.setState({ models: [onPhone, onComputer] });
  useAnsweringModelStore.setState({ model: onPhone });
  useChatStore.setState({ chats: [], phantomChat: null });
  useLLMStore.setState({ activeChatId: null });
});

describe('which questions of the open chat may leave the phone', () => {
  it('is none in a chat without documents while hard questions stay here', () => {
    openChat(plainChat);

    expect(renderHook(useQuestionsThatMayLeavePhone).result.current).toBeNull();
  });

  it('is the document questions once the chat has a document and a computer reads them', () => {
    openChat(chatWithDocument);

    expect(renderHook(useQuestionsThatMayLeavePhone).result.current).toBe(
      'documents'
    );
  });

  it('is the document questions of a chat that is not saved yet', () => {
    useChatStore.setState({ phantomChat: chatWithDocument });

    expect(renderHook(useQuestionsThatMayLeavePhone).result.current).toBe(
      'documents'
    );
  });

  it('is none when documents were told to stay on the phone', () => {
    openChat(chatWithDocument);
    useSettingsStore.getState().setSendsDocumentsToOwnComputer(false);

    expect(renderHook(useQuestionsThatMayLeavePhone).result.current).toBeNull();
  });

  it('is the hard questions once the person lets them go to a bigger model', () => {
    openChat(plainChat);
    useSettingsStore.getState().setSendsHardQuestionsToBiggerModel(true);

    expect(renderHook(useQuestionsThatMayLeavePhone).result.current).toBe(
      'hardQuestions'
    );
  });

  it('is none when no model is connected', () => {
    openChat(chatWithDocument);
    useModelStore.setState({ models: [onPhone] });
    useSettingsStore.getState().setSendsHardQuestionsToBiggerModel(true);

    expect(renderHook(useQuestionsThatMayLeavePhone).result.current).toBeNull();
  });
});
