import { useShallow } from 'zustand/react/shallow';
import {
  biggerModelOfferedTo,
  documentReaderOfferedTo,
} from '../components/chat-screen/biggerModelOfferedTo';
import {
  DOCUMENT_QUESTIONS_LEAVE_LABEL,
  HARD_QUESTIONS_LEAVE_LABEL,
} from '../constants/hosted-models';
import { useAnsweringModelStore } from '../store/answeringModelStore';
import { useChatStore } from '../store/chatStore';
import { useLLMStore } from '../store/llmStore';
import { useModelStore } from '../store/modelStore';
import { useSettingsStore } from '../store/settingsStore';

export type QuestionsThatMayLeavePhone = 'documents' | 'hardQuestions' | null;

export const useQuestionsThatMayLeavePhone = (): QuestionsThatMayLeavePhone => {
  const model = useAnsweringModelStore((state) => state.model);
  const activeChatId = useLLMStore((state) => state.activeChatId);
  const chatHasDocuments = useChatStore((state) => {
    const chat =
      activeChatId === null
        ? state.phantomChat
        : state.chats.find((candidate) => candidate.id === activeChatId);
    return (chat?.enabledSources ?? []).length > 0;
  });
  useSettingsStore(
    useShallow((state) => [
      state.sendsDocumentsToOwnComputer,
      state.sendsHardQuestionsToBiggerModel,
      state.chosenBiggerModelId,
    ])
  );
  useModelStore((state) => state.models);

  if (chatHasDocuments && documentReaderOfferedTo(model)) return 'documents';
  if (biggerModelOfferedTo(model)) return 'hardQuestions';
  return null;
};

export const labelForQuestionsThatMayLeave = (
  questions: QuestionsThatMayLeavePhone
): string | null => {
  if (questions === 'documents') return DOCUMENT_QUESTIONS_LEAVE_LABEL;
  if (questions === 'hardQuestions') return HARD_QUESTIONS_LEAVE_LABEL;
  return null;
};
