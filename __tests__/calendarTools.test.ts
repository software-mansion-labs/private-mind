import {
  ACCESS_DENIED,
  createCalendarTools,
  describeCalendar,
  parseCalendarDay,
  parseCalendarStart,
  type CalendarToolDeps,
} from '../utils/tools/calendarTools';
import type { ChatTool } from '../utils/tools/chatTools';

const NOW = new Date(2026, 11, 3, 10, 15);

const makeDeps = (overrides: Partial<CalendarToolDeps> = {}) => ({
  now: () => NOW,
  readEvents: jest.fn(async () => []),
  addEvent: jest.fn(async () => 'unknown' as const),
  ...overrides,
});

const toolNamed = (tools: ChatTool[], name: string) =>
  tools.find((tool) => tool.schema.name === name)!;

describe('calendar days and starts', () => {
  it.each([
    ['today', new Date(2026, 11, 3)],
    ['Tomorrow', new Date(2026, 11, 4)],
    ['2026-12-31', new Date(2026, 11, 31)],
    ['jutro', new Date(2026, 11, 4)],
    ['pojutrze', new Date(2026, 11, 5)],
    ['कल', new Date(2026, 11, 4)],
    ['परसों', new Date(2026, 11, 5)],
    ['übermorgen', new Date(2026, 11, 5)],
    ['5 December 2026', new Date(2026, 11, 5)],
    ['Friday, 4 December 2026', new Date(2026, 11, 4)],
    ['Friday', new Date(2026, 11, 4)],
    ['thursday', new Date(2026, 11, 3)],
    ['Wednesday', new Date(2026, 11, 9)],
    ['w piątek', new Date(2026, 11, 4)],
    ['niedzielę', new Date(2026, 11, 6)],
    ['सोमवार', new Date(2026, 11, 7)],
    ['this week', new Date(2026, 11, 3)],
    ['next week', new Date(2026, 11, 7)],
    ['w przyszłym tygodniu', new Date(2026, 11, 7)],
    ['this weekend', new Date(2026, 11, 5)],
    ['pojutrze o 18:00', new Date(2026, 11, 5)],
    ['tomorrow at 6 pm', new Date(2026, 11, 4)],
  ])('reads %s', (raw, expected) => {
    expect(parseCalendarDay(raw, NOW)).toEqual(expected);
  });

  it.each([
    'next month',
    '2026-02-30',
    '12/05/2026',
    '30 February 2026',
    '5 Grudnia 2026',
    'Soon, 5 December 2026',
  ])('refuses %s', (raw) => {
    expect(parseCalendarDay(raw, NOW)).toBeNull();
  });

  it('reads a start as a day and a 24-hour time', () => {
    expect(parseCalendarStart('2026-12-05 14:30', NOW)).toEqual(
      new Date(2026, 11, 5, 14, 30)
    );
    expect(parseCalendarStart('tomorrow 9:00', NOW)).toEqual(
      new Date(2026, 11, 4, 9, 0)
    );
    expect(parseCalendarStart('कल 18:00', NOW)).toEqual(
      new Date(2026, 11, 4, 18, 0)
    );
    expect(parseCalendarStart('Friday, 4 December 2026 18:00', NOW)).toEqual(
      new Date(2026, 11, 4, 18, 0)
    );
    expect(parseCalendarStart('2026-12-05T25:00', NOW)).toBeNull();
  });

  it.each([
    ['jutro o 18:00', new Date(2026, 11, 4, 18, 0)],
    ['Tomorrow 6:00 PM', new Date(2026, 11, 4, 18, 0)],
    ['tomorrow 6 pm', new Date(2026, 11, 4, 18, 0)],
    ['Friday at 7:30 am', new Date(2026, 11, 4, 7, 30)],
    ['सोमवार 7:00', new Date(2026, 11, 7, 7, 0)],
    ['tomorrow 12 am', new Date(2026, 11, 4, 0, 0)],
    ['jutro 8', new Date(2026, 11, 4, 8, 0)],
    ['jutro o 8', new Date(2026, 11, 4, 8, 0)],
    ['tomorrow 18', new Date(2026, 11, 4, 18, 0)],
    ['2026-12-05 8', new Date(2026, 11, 5, 8, 0)],
  ])('reads the start %s', (raw, expected) => {
    expect(parseCalendarStart(raw, NOW)).toEqual(expected);
  });

  it.each(['6 PM', 'tomorrow 13 pm', 'next month 9:00', 'December 9'])(
    'refuses the start %s',
    (raw) => {
      expect(parseCalendarStart(raw, NOW)).toBeNull();
    }
  );
});

describe('describeCalendar', () => {
  it('lists each day with its events in time order, and says when a day is empty', () => {
    const text = describeCalendar(
      [
        {
          title: 'Dentist',
          start: new Date(2026, 11, 3, 14, 0),
          end: new Date(2026, 11, 3, 14, 45),
          allDay: false,
          location: 'Smile Clinic',
        },
        {
          title: 'Standup',
          start: new Date(2026, 11, 3, 9, 0),
          end: new Date(2026, 11, 3, 9, 15),
          allDay: false,
        },
      ],
      new Date(2026, 11, 3),
      2
    );
    expect(text).toBe(
      'Thursday, 3 December 2026:\n' +
        '- 09:00–09:15: Standup\n' +
        '- 14:00–14:45: Dentist (Smile Clinic)\n' +
        'Friday, 4 December 2026: no events'
    );
  });
});

describe('read_calendar', () => {
  it('reads the days the model asked for', async () => {
    const deps = makeDeps();
    const read = toolNamed(createCalendarTools(deps), 'read_calendar');
    await read.execute({ date: 'tomorrow', days: '3' });
    expect(deps.readEvents).toHaveBeenCalledWith(
      new Date(2026, 11, 4),
      new Date(2026, 11, 7)
    );
  });

  it('reads a day written the way the tools describe days (S26: cal-hi-1)', async () => {
    const deps = makeDeps();
    const read = toolNamed(createCalendarTools(deps), 'read_calendar');
    await read.execute({ date: '5 December 2026' });
    expect(deps.readEvents).toHaveBeenCalledWith(
      new Date(2026, 11, 5),
      new Date(2026, 11, 6)
    );
  });

  it('tells the model when the calendar may not be read', async () => {
    const read = toolNamed(
      createCalendarTools(makeDeps({ readEvents: async () => ACCESS_DENIED })),
      'read_calendar'
    );
    await expect(read.execute({ date: 'today' })).resolves.toEqual({
      content: expect.stringMatching(/may not read the calendar/),
      access: 'calendar',
    });
  });
});

describe('add_calendar_event', () => {
  it('shows the day, hours and title on the card before anything opens', async () => {
    const deps = makeDeps();
    const add = toolNamed(createCalendarTools(deps), 'add_calendar_event');
    expect(
      await add.confirmation!({
        title: 'Dentist',
        start: '2026-12-05 14:00',
        minutes: '30',
      })
    ).toEqual({
      title: 'Add to calendar?',
      detail: 'Saturday, 5 December 2026, 14:00–14:30 · Dentist',
      confirmLabel: 'Open calendar',
    });
    expect(deps.addEvent).not.toHaveBeenCalled();
  });

  it('opens the calendar with an hour-long event when no length is given', async () => {
    const deps = makeDeps();
    const add = toolNamed(createCalendarTools(deps), 'add_calendar_event');
    await expect(
      add.execute({ title: 'Call', start: 'tomorrow 9:00' })
    ).resolves.toMatch(/^Not saved yet: the calendar app opened "Call"/);
    expect(deps.addEvent).toHaveBeenCalledWith({
      title: 'Call',
      start: new Date(2026, 11, 4, 9, 0),
      end: new Date(2026, 11, 4, 10, 0),
      location: undefined,
    });
  });

  it.each([
    [
      'saved',
      /^Saved: the user added "Call" on Friday, 4 December 2026, 09:00–10:00/,
    ],
    ['closed', /^Not saved: the user closed the calendar form/],
    ['failed', /^Failed: no calendar app/],
  ] as const)(
    'tells the model what the form reported: %s',
    async (outcome, reply) => {
      const add = toolNamed(
        createCalendarTools(makeDeps({ addEvent: async () => outcome })),
        'add_calendar_event'
      );
      await expect(
        add.execute({ title: 'Call', start: 'tomorrow 9:00' })
      ).resolves.toMatch(reply);
    }
  );

  it('asks for calendar access through the Open Settings card when the form may not open', async () => {
    const add = toolNamed(
      createCalendarTools(makeDeps({ addEvent: async () => ACCESS_DENIED })),
      'add_calendar_event'
    );
    await expect(
      add.execute({ title: 'Call', start: 'tomorrow 9:00' })
    ).resolves.toEqual({
      content: expect.stringMatching(/may not add events to the calendar/),
      access: 'calendar',
    });
  });

  it('asks the user for the time it cannot place instead of explaining formats', async () => {
    const add = toolNamed(
      createCalendarTools(makeDeps()),
      'add_calendar_event'
    );
    expect(
      await add.confirmation!({ title: 'Lunch', start: 'Friday noon' })
    ).toEqual({
      error: expect.stringMatching(
        /no day and hour could be read from "Friday noon"\. Ask the user for it in one short question/
      ),
    });
  });

  it.each([
    [{ start: 'jutro 8' }, 'what the event is'],
    [{ title: 'Dentist' }, 'the day and hour'],
    [{}, 'what the event is and the day and hour'],
  ])(
    'asks for every missing detail before any card shows: %p',
    async (args, missing) => {
      const deps = makeDeps();
      const add = toolNamed(createCalendarTools(deps), 'add_calendar_event');
      expect(await add.confirmation!(args)).toEqual({
        error: expect.stringContaining(
          `still needs ${missing}. Ask the user for`
        ),
      });
      expect(deps.addEvent).not.toHaveBeenCalled();
    }
  );

  it('refuses a start before now and tells the model what day it is', async () => {
    const deps = makeDeps();
    const add = toolNamed(createCalendarTools(deps), 'add_calendar_event');
    expect(
      await add.confirmation!({
        title: 'Lunch with Ania',
        start: '2024-08-20 13:00',
      })
    ).toEqual({
      error: expect.stringMatching(
        /^Error: "2024-08-20 13:00" is in the past; it is now Thursday, 3 December 2026, 10:15\. If the user named the day, count it from today and call again/
      ),
    });
    await expect(
      add.execute({ title: 'Standup', start: 'today 9:00' })
    ).resolves.toMatch(/is in the past/);
    expect(deps.addEvent).not.toHaveBeenCalled();
  });

  it('accepts a start later today', async () => {
    const add = toolNamed(
      createCalendarTools(makeDeps()),
      'add_calendar_event'
    );
    expect(
      await add.confirmation!({ title: 'Call', start: 'today 10:30' })
    ).toMatchObject({ title: 'Add to calendar?' });
  });
});
