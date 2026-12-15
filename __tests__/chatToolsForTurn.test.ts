import {
  chatToolsForTurn,
  closingQuestionOf,
  toolsUsedInPreviousAnswer,
} from '../components/chat-screen/send/chatToolsForTurn';
import { toolPromptLayout } from '../constants/tool-calling';
import { useSettingsStore } from '../store/settingsStore';
import type { Model } from '../database/modelRepository';
import { useLLMStore } from '../store/llmStore';
import type { Message } from '../database/chatRepository';

const answer = (content: string, tools: string[]): Message =>
  ({
    id: 2,
    chatId: 7,
    role: 'assistant',
    content,
    retrievalStats: {
      tools: tools.map((name) => ({ name, label: name, status: 'ok', ms: 1 })),
    },
  }) as unknown as Message;

describe('closingQuestionOf', () => {
  it.each([
    [
      'Ktoś dzwonił o 15:56. Chcesz, abym oddzwonił na numer 601 300 400?',
      'Chcesz, abym oddzwonił na numer 601 300 400?',
    ],
    ['Done!\nShould I text her?', 'Should I text her?'],
  ])('takes the last question of %j', (answer, question) => {
    expect(closingQuestionOf(answer)).toBe(question);
  });

  it('finds nothing when the answer does not end with a question', () => {
    expect(
      closingQuestionOf('Is it raining? It is sunny today.')
    ).toBeUndefined();
  });
});

describe('toolsUsedInPreviousAnswer', () => {
  it('names the tools the last finished answer of this chat used', () => {
    useLLMStore.setState({
      activeChatId: 7,
      activeChatMessages: [
        { id: 1, chatId: 7, role: 'user', content: 'Email Tomasz' } as Message,
        answer('Cancelled. Nothing was done.', ['send_email']),
        { id: 3, chatId: 7, role: 'user', content: 'I meant 2,450' } as Message,
        answer('', []),
      ],
    });

    expect(toolsUsedInPreviousAnswer(7)).toEqual(['send_email']);
  });

  it('names nothing for a chat that is not on screen', () => {
    useLLMStore.setState({
      activeChatId: 8,
      activeChatMessages: [answer('Done.', ['send_email'])],
    });

    expect(toolsUsedInPreviousAnswer(7)).toEqual([]);
  });
});

describe('chatToolsForTurn with the stable tool catalog', () => {
  const lfm3 = { modelName: 'LFM 3 - 1.7B', id: 1 } as unknown as Model;
  const turnFor = (question: string) =>
    chatToolsForTurn({
      question,
      chatId: 7,
      model: lfm3,
      thinkingEnabled: false,
      webSearchEnabled: false,
      searchWeb: async () => '',
    });

  beforeEach(() => {
    toolPromptLayout.stablePrefix = true;
    useSettingsStore.setState({ toolCallingEnabled: true });
    useLLMStore.setState({ activeChatId: 7, activeChatMessages: [] });
  });

  afterEach(() => {
    toolPromptLayout.stablePrefix = false;
  });

  it('sends a question no tool fits without the catalog', () => {
    expect(turnFor('Write me a haiku about autumn.')).toBeUndefined();
  });

  it('sends the whole catalog, with the turn allowed only its own tools, when a tool fits', () => {
    const turn = turnFor('What is 17 times 23?');
    expect(turn?.allowed).toContain('calculate');
    expect(turn!.tools.length).toBeGreaterThan(turn!.allowed!.length);
  });
});
