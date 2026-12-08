import { runToolLoop, type ToolRoundResult } from '../utils/tools/runToolLoop';
import { createCalendarTools } from '../utils/tools/calendarTools';
import { userSaidATime } from '../utils/tools/userSaidATime';

describe('userSaidATime', () => {
  it.each([
    'Dodaj wydarzenie na jutro 8',
    'Team lunch at 13:00',
    'jutro wieczorem',
    'tomorrow at noon',
    'डॉक्टर, शाम 5 बजे',
    'कल सुबह',
  ])('hears a time in %p', (words) => {
    expect(userSaidATime(words)).toBe(true);
  });

  it.each([
    'Add an event tomorrow',
    'Dodaj spotkanie z Anią',
    'कल एक इवेंट जोड़ो',
  ])('hears no time in %p', (words) => {
    expect(userSaidATime(words)).toBe(false);
  });
});

describe('a calendar event at a time the user never gave', () => {
  const deps = () => ({
    now: () => new Date(2026, 11, 8, 10, 0),
    readEvents: jest.fn(async () => []),
    addEvent: jest.fn(async () => 'saved' as const),
    updateEvent: jest.fn(async () => 'saved' as const),
  });

  it('asks for the time instead of showing a card for midnight', async () => {
    const calendar = deps();
    const confirmAction = jest.fn(async () => true);
    const replies = [
      '<tool_call>\n<function=add_calendar_event>\n<parameter=title>\nTomorrow\n</parameter>\n<parameter=start>\n2026-12-09 00:00\n</parameter>\n</function>\n</tool_call>',
      'What time should it start?',
    ];
    const result = await runToolLoop<ToolRoundResult>({
      messages: [{ role: 'user', content: 'Add an event tomorrow' }],
      toolSet: { tools: createCalendarTools(calendar), guidance: '' },
      maxRounds: 3,
      generate: async () => ({ response: replies.shift()! }),
      isStopped: () => false,
      confirmAction,
    });
    expect(confirmAction).not.toHaveBeenCalled();
    expect(calendar.addEvent).not.toHaveBeenCalled();
    expect(result.exchange.at(-1)?.content).toMatch(
      /the user has not said a time yet/
    );
  });
});

describe('the words the time check reads in a turn with turn instructions', () => {
  it('still asks for the time when only the instructions carry digits', async () => {
    const calendar = {
      now: () => new Date(2026, 11, 8, 10, 0),
      readEvents: jest.fn(async () => []),
      addEvent: jest.fn(async () => 'saved' as const),
      updateEvent: jest.fn(async () => 'saved' as const),
    };
    const confirmAction = jest.fn(async () => true);
    const replies = [
      '<tool_call>\n<function=add_calendar_event>\n<parameter=title>\nTomorrow\n</parameter>\n<parameter=start>\n2026-12-09 00:00\n</parameter>\n</function>\n</tool_call>',
      'What time should it start?',
    ];
    const result = await runToolLoop<ToolRoundResult>({
      messages: [
        {
          role: 'user',
          content:
            '[For this answer: Today is Tuesday, 8 December 2026, 10:00.]\n\nAdd an event tomorrow\n\n(Tools for this message: add_calendar_event. Call no other tool.)',
        },
      ],
      toolSet: { tools: createCalendarTools(calendar), guidance: '' },
      maxRounds: 3,
      generate: async () => ({ response: replies.shift()! }),
      isStopped: () => false,
      confirmAction,
    });
    expect(confirmAction).not.toHaveBeenCalled();
    expect(result.exchange.at(-1)?.content).toMatch(/has not said a time/);
  });
});
