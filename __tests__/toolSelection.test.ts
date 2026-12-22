import prompts from './fixtures/toolPrompts.json';
import { createChatTools, type ChatTool } from '../utils/tools/chatTools';
import {
  cuedToolNames,
  selectToolsForTurn,
} from '../utils/tools/toolSelection';
import { MAX_TOOLS_PER_TURN } from '../constants/tool-calling';

const allTools = (): ChatTool[] =>
  createChatTools({
    now: () => new Date(2026, 10, 26),
    readDeviceStatus: async () => ({
      batteryLevel: 1,
      charging: true,
      freeStorageBytes: 1,
      totalStorageBytes: 1,
    }),
    searchWeb: async () => '',
    searchDocuments: async () => '',
    searchConversations: async () => '',
    convertCurrency: async () => '',
    actions: {
      copyText: async () => {},
      openUrl: async () => true,
      openMap: async () => true,
      clock: { setTimer: async () => true, setAlarm: async () => true },
    },
  }).tools;

const browsingAgentTools = (): ChatTool[] => {
  const base = allTools();
  const stubOf = (name: string): ChatTool => ({
    ...base.find((tool) => tool.schema.name === 'web_search')!,
    schema: {
      ...base.find((tool) => tool.schema.name === 'web_search')!.schema,
      name,
    },
  });
  return [
    ...base.filter((tool) => tool.schema.name !== 'web_search'),
    ...['web_search', 'open_page', 'find_in_page', 'click_on_page'].map(stubOf),
  ];
};

type Prompt = (typeof prompts)[number] & { web?: boolean; docs?: boolean };

type Turn = { text: string; web?: boolean; docs?: boolean };

const offeredFor = (prompt: Turn) =>
  selectToolsForTurn(
    prompt.text,
    { hasDocuments: prompt.docs === true, webEnabled: prompt.web === true },
    allTools()
  ).map((tool) => tool.schema.name);

const missesOf = (prompt: Prompt) =>
  prompt.expect.filter((name) => !offeredFor(prompt).includes(name));

const ACTIONS = [
  'set_timer',
  'set_reminder',
  'copy_to_clipboard',
  'open_link',
  'open_map',
];

describe('selectToolsForTurn', () => {
  it('reads a page instead of opening it in the browser when web is on and the user wants something from it', () => {
    expect(
      offeredFor({
        text: 'Open https://github.com/settings/profile and tell me my GitHub display name.',
        web: true,
      })
    ).not.toContain('open_link');
    expect(
      offeredFor({
        text: 'Otwórz stronę onet.pl i sprawdź, co piszą',
        web: true,
      })
    ).not.toContain('open_link');
  });

  it('still opens a link in the browser when that is all the user asks for', () => {
    expect(
      offeredFor({ text: 'Open github.com/software-mansion', web: true })
    ).toContain('open_link');
    expect(
      offeredFor({
        text: 'Open https://github.com/settings/profile and tell me my name',
      })
    ).toContain('open_link');
  });

  it('knows all thirteen tools when every dependency is there', () => {
    expect(allTools()).toHaveLength(13);
  });

  it(`never offers more than ${MAX_TOOLS_PER_TURN} tools`, () => {
    for (const prompt of prompts as Prompt[]) {
      expect(offeredFor(prompt).length).toBeLessThanOrEqual(MAX_TOOLS_PER_TURN);
    }
  });

  it('offers the date and the calculator when nothing else is cued', () => {
    expect(offeredFor({ text: 'Write a haiku about autumn.' })).toEqual([
      'calculate',
      'get_current_datetime',
    ]);
  });

  it('offers an action only when the question names it', () => {
    expect(offeredFor({ text: 'Tell me about Paris.' })).not.toEqual(
      expect.arrayContaining(['open_map'])
    );
    expect(offeredFor({ text: 'Show Paris on the map.' })).toContain(
      'open_map'
    );
  });

  it('offers document search whenever the chat has documents', () => {
    expect(offeredFor({ text: 'What is the deposit?', docs: true })).toContain(
      'search_documents'
    );
  });

  it('offers web search whenever Web is on, and never when it is off', () => {
    expect(offeredFor({ text: 'Hello', web: true })).toContain('web_search');
    expect(offeredFor({ text: 'Search the latest news' })).not.toContain(
      'web_search'
    );
  });

  it('puts a cued action ahead of the defaults when the list is full', () => {
    const offered = offeredFor({
      text: 'Remind me at 18:30 to check the battery, today, and copy 5 km in miles',
      docs: true,
      web: true,
    });
    expect(offered.slice(0, 2)).toEqual(['set_reminder', 'copy_to_clipboard']);
    expect(offered).toHaveLength(MAX_TOOLS_PER_TURN);
  });

  it('keeps the calculator when a web question asks for a difference in a currency', () => {
    const offered = selectToolsForTurn(
      'Which costs more right now: one bitcoin or one kilogram of gold? By how much in US dollars?',
      { hasDocuments: false, webEnabled: true },
      browsingAgentTools()
    ).map((tool) => tool.schema.name);
    expect(offered).toEqual(
      expect.arrayContaining([
        'calculate',
        'convert_units',
        'web_search',
        'open_page',
        'find_in_page',
      ])
    );
  });

  it.each([
    'What is the battery capacity of the iPhone 16 Pro?',
    'Jaka jest pojemność baterii w Galaxy S24?',
    'Wie groß ist die Akkukapazität des Pixel 9?',
  ])(
    'leaves this phone’s status out of a battery specification question: %s',
    (question) => {
      const offered = selectToolsForTurn(
        question,
        { hasDocuments: false, webEnabled: true },
        browsingAgentTools()
      ).map((tool) => tool.schema.name);
      expect(offered).not.toContain('get_device_status');
      expect(offered).toContain('web_search');
    }
  );

  it('still offers this phone’s status when asked how much battery is left', () => {
    expect(cuedToolNames('How much battery do I have left?')).toContain(
      'get_device_status'
    );
  });

  it('offers the time tool next to the browsing tools for a time-zone question', () => {
    const offered = selectToolsForTurn(
      'Która jest teraz godzina w Tokio, jeśli w Warszawie jest 15:00?',
      { hasDocuments: false, webEnabled: true },
      browsingAgentTools()
    ).map((tool) => tool.schema.name);
    expect(offered).toEqual(
      expect.arrayContaining(['convert_time', 'web_search', 'open_page'])
    );
  });

  it('offers the time tool for a follow-up that only names another city', () => {
    const offeredWhen = (continuesTimeQuestion: boolean) =>
      selectToolsForTurn(
        'A w Nowym Jorku?',
        { hasDocuments: false, webEnabled: true, continuesTimeQuestion },
        browsingAgentTools()
      ).map((tool) => tool.schema.name);
    expect(offeredWhen(true)).toContain('convert_time');
    expect(offeredWhen(false)).not.toContain('convert_time');
  });

  it('offers the calculator when the turn asks for a figure worked out from the pages', () => {
    const offeredWhen = (computes: boolean) =>
      selectToolsForTurn(
        'How much interest would £20,000 earn in a year at this rate, before tax?',
        { hasDocuments: false, webEnabled: true, computes },
        browsingAgentTools()
      ).map((tool) => tool.schema.name);
    expect(offeredWhen(true)).toEqual(
      expect.arrayContaining(['calculate', 'web_search', 'open_page'])
    );
    expect(offeredWhen(false)).not.toContain('calculate');
  });

  it('never treats a tool without cues as named by the question', () => {
    const cued = cuedToolNames('Which costs more right now?');
    expect(cued).not.toContain('find_in_page');
    expect(cued).not.toContain('click_on_page');
  });

  it('reads cues in Polish and Hindi', () => {
    expect(cuedToolNames('Ustaw minutnik na 15 minut')).toContain('set_timer');
    expect(cuedToolNames('ताज महल नक्शे पर दिखाओ')).toContain('open_map');
  });

  it('cues the calculator on bare arithmetic', () => {
    expect(cuedToolNames('17*23?')).toContain('calculate');
  });

  it('offers the expected tool for every prompt in the evaluation set', () => {
    const misses = (prompts as Prompt[])
      .filter((prompt) => missesOf(prompt).length > 0)
      .map((prompt) => `${prompt.id}: ${missesOf(prompt).join(',')}`);
    expect(misses).toEqual([]);
  });

  it('keeps actions away from most questions that only talk about them', () => {
    const offeredAnAction = (prompts as Prompt[])
      .filter((prompt) => prompt.cat === 'no-action' || prompt.cat === 'none')
      .filter((prompt) =>
        offeredFor(prompt).some((name) => ACTIONS.includes(name))
      )
      .map((prompt) => prompt.id);
    expect(offeredAnAction).toEqual([
      'na-en-1',
      'na-en-2',
      'na-en-3',
      'na-pl-1',
      'na-pl-2',
      'na-hi-1',
    ]);
  });
});

describe('selection on prompts it was not tuned on', () => {
  const heldOut = require('./fixtures/toolPromptsHeldOut.json') as Prompt[];

  it('misses only the cues it has no word for', () => {
    const misses = heldOut
      .filter((prompt) => missesOf(prompt).length > 0)
      .map((prompt) => prompt.id);
    expect(misses).toEqual([]);
  });
});
