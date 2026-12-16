import { answerLanguageNote } from '../answerLanguageTurn';
import type { QuestionLanguage } from '../questionLanguage';

const QUESTION_LANGUAGE_AFTER_RESULT =
  " (Answer in the language of the user's question.)";

export const withAnswerLanguageAfterToolResults = <
  M extends { role: string; content: string },
>(
  messages: M[],
  language: QuestionLanguage | null
): M[] => {
  const anchor = language
    ? ` ${answerLanguageNote(language)}`
    : QUESTION_LANGUAGE_AFTER_RESULT;
  return messages.map((message) =>
    message.role === 'tool'
      ? { ...message, content: `${message.content}${anchor}` }
      : message
  );
};
