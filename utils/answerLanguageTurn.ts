import type { LLMMessage } from '../types/llmMessage';
import { isRequestedLanguage, type QuestionLanguage } from './questionLanguage';

const UNNAMED_LANGUAGE_INSTRUCTION =
  "(Answer in the same language as the user's latest message.)";

const REQUESTED_LANGUAGE_INSTRUCTION =
  '(Write what the user asked for in the language they named; every other word in the language the user wrote in.)';

export const answerLanguageNote = (
  language: QuestionLanguage | null
): string => {
  if (isRequestedLanguage(language)) return REQUESTED_LANGUAGE_INSTRUCTION;
  return language
    ? `(Answer in ${language.name}.)`
    : UNNAMED_LANGUAGE_INSTRUCTION;
};

export const answerLanguageTurn = (
  language: QuestionLanguage | null
): LLMMessage => ({
  role: 'system',
  content: answerLanguageNote(language),
});

const endsWithAnswerLanguageTurn = (messages: LLMMessage[]): boolean =>
  messages.length > 1 && messages.at(-1)!.role === 'system';

export const withoutAnswerLanguageTurn = (
  messages: LLMMessage[]
): LLMMessage[] =>
  endsWithAnswerLanguageTurn(messages) ? messages.slice(0, -1) : messages;

export const withAnswerLanguageTurn = (
  messages: LLMMessage[],
  language: QuestionLanguage | null
): LLMMessage[] => [
  ...withoutAnswerLanguageTurn(messages),
  answerLanguageTurn(language),
];

export const questionTurnOf = (
  messages: LLMMessage[]
): LLMMessage | undefined => withoutAnswerLanguageTurn(messages).at(-1);
