import { answerLanguageAnchor } from '../promptUtils';
import type { QuestionLanguage } from '../questionLanguage';

export const withAnswerLanguageAfterToolResults = <
  M extends { role: string; content: string },
>(
  messages: M[],
  language: QuestionLanguage | null
): M[] => {
  const anchor = answerLanguageAnchor(language);
  return messages.map((message) =>
    message.role === 'tool'
      ? { ...message, content: `${message.content}${anchor}` }
      : message
  );
};
