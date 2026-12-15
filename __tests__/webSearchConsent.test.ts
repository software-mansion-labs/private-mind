import { createChatTools } from '../utils/tools/chatTools';
import { runToolLoop, type ToolRoundResult } from '../utils/tools/runToolLoop';
import { selectToolsForTurn } from '../utils/tools/toolSelection';

const toolsWith = (webSearchNeedsConsent: boolean) =>
  createChatTools({
    now: () => new Date(2026, 11, 8, 12, 0),
    readDeviceStatus: async () => ({
      batteryLevel: null,
      charging: null,
      freeStorageBytes: null,
      totalStorageBytes: null,
    }),
    searchWeb: async () => 'Karol Nawrocki has been the president since 2025.',
    webSearchNeedsConsent,
  });

const webTool = (consent: boolean) =>
  toolsWith(consent).tools.find((tool) => tool.schema.name === 'web_search')!;

describe('web search while Web is off in the chat', () => {
  it('asks before it searches, and says the search is a one-off', async () => {
    expect(
      await webTool(true).confirmation!({ query: 'prezydent Polski' })
    ).toEqual({
      title: 'Search the web?',
      detail:
        'prezydent Polski\nWeb search is off in this chat; this searches once.',
      confirmLabel: 'Search',
    });
  });

  it('searches without asking when Web is on', () => {
    expect(webTool(false).confirmation).toBeUndefined();
  });

  it.each([
    'Kto jest obecnie prezydentem Polski?',
    'Who is the current president of the USA?',
  ])('is offered for a question about something current: %p', (question) => {
    const offered = selectToolsForTurn(
      question,
      { hasDocuments: false, webEnabled: false, webOnRequest: true },
      toolsWith(true).tools
    ).map((tool) => tool.schema.name);
    expect(offered).toContain('web_search');
  });

  it('is not offered for a question that needs nothing current', () => {
    const offered = selectToolsForTurn(
      'Napisz krótki wierszyk o kocie.',
      { hasDocuments: false, webEnabled: false, webOnRequest: true },
      toolsWith(true).tools
    ).map((tool) => tool.schema.name);
    expect(offered).not.toContain('web_search');
  });

  it('lets the model answer from what it knows when the user says no, instead of a canned "cancelled"', async () => {
    const replies = [
      '<tool_call>\n<function=web_search>\n<parameter=query>\nprezydent Polski\n</parameter>\n</function>\n</tool_call>',
      'Według mojej wiedzy prezydentem jest Karol Nawrocki, ale to może być nieaktualne.',
    ];
    const generate = jest.fn(async () => ({ response: replies.shift()! }));
    const result = await runToolLoop<ToolRoundResult>({
      messages: [
        { role: 'user', content: 'Kto jest obecnie prezydentem Polski?' },
      ],
      toolSet: toolsWith(true),
      maxRounds: 3,
      generate,
      isStopped: () => false,
      confirmAction: async () => false,
      answerDeclined: () => ({
        response: 'Anulowano. Nic nie zostało zrobione.',
      }),
    });
    expect(result.outcome).toBe('declined');
    expect(result.result.response).toContain('może być nieaktualne');
    expect(result.exchange.at(-1)?.content).toMatch(
      /chose not to search the web/
    );
  });
});
