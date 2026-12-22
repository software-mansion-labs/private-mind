import {
  chatToolsForTurn,
  toolsUsedInPreviousAnswer,
} from '../components/chat-screen/send/chatToolsForTurn';
import { toolPromptLayout } from '../constants/tool-calling';
import { useSettingsStore } from '../store/settingsStore';
import type { Model } from '../database/modelRepository';
import { useLLMStore } from '../store/llmStore';
import type { Message } from '../database/chatRepository';
import { TOOL_GROUPS } from '../constants/tool-groups';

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

describe('chatToolsForTurn with tool groups switched off', () => {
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
  const offeredNames = (question: string) => {
    const turn = turnFor(question);
    return [
      ...(turn?.tools.map((tool) => tool.schema.name) ?? []),
      ...(turn?.allowed ?? []),
    ];
  };

  beforeEach(() => {
    useSettingsStore.setState({
      toolCallingEnabled: true,
      disabledToolGroups: [],
    });
    useLLMStore.setState({ activeChatId: 7, activeChatMessages: [] });
  });

  afterEach(() => {
    toolPromptLayout.stablePrefix = false;
    useSettingsStore.setState({ disabledToolGroups: [] });
  });

  it.each([false, true])(
    'never offers a tool of a disabled group (stable catalog: %s)',
    (stablePrefix) => {
      toolPromptLayout.stablePrefix = stablePrefix;
      expect(offeredNames('What is 17 times 23?')).toContain('calculate');

      useSettingsStore
        .getState()
        .setToolGroupEnabled('date-time-calculator', false);

      const names = offeredNames('What is 17 times 23? What time is it?');
      expect(names).not.toContain('calculate');
      expect(names).not.toContain('get_current_datetime');
    }
  );

  it.each([false, true])(
    'sends no tools when every group is off (stable catalog: %s)',
    (stablePrefix) => {
      toolPromptLayout.stablePrefix = stablePrefix;
      useSettingsStore.setState({
        disabledToolGroups: TOOL_GROUPS.map((group) => group.id),
      });

      expect(turnFor('What is 17 times 23?')).toBeUndefined();
      expect(turnFor('Set a timer for 5 minutes')).toBeUndefined();
    }
  );
});
