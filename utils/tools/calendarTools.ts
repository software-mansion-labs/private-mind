import { NO_TIME_GIVEN, userSaidATime } from './userSaidATime';
import {
  needsAccess,
  type ChatTool,
  type ToolConfirmation,
  type ToolOutput,
} from './chatTools';
import { clockTextOf, dayFromDescription, describeDay } from './dateText';
import { ASK_THE_USER, missingArgument, stringArgument } from './toolArguments';

export interface CalendarEntry {
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location?: string;
}

export interface NewCalendarEntry {
  title: string;
  start: Date;
  end: Date;
  location?: string;
}

export const ACCESS_DENIED = 'denied';

export type EventFormOutcome =
  'saved' | 'closed' | 'unknown' | 'failed' | typeof ACCESS_DENIED;

export interface CalendarToolDeps {
  now: () => Date;
  readEvents: (
    from: Date,
    to: Date
  ) => Promise<CalendarEntry[] | typeof ACCESS_DENIED>;
  addEvent: (entry: NewCalendarEntry) => Promise<EventFormOutcome>;
}

const MS_PER_MINUTE = 60_000;
const MAX_DAYS = 14;
const MAX_EVENT_MINUTES = 24 * 60;
const DEFAULT_EVENT_MINUTES = 60;
const MAX_LISTED_EVENTS = 40;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_AND_TIME =
  /^(.+?)[ T,]+(?:(?:o|at|um|godz\.?)\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i;
const TRAILING_TIME =
  /[ ,]+(?:(?:o|at|um|godz\.?)\s+)?\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?$/i;
const WEEKDAY_PREFIX = /^(?:on|this|w|we|na)\s+/;
const WEEKDAY_NUMBERS: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
  niedziela: 0,
  niedzielę: 0,
  poniedziałek: 1,
  wtorek: 2,
  środa: 3,
  środę: 3,
  czwartek: 4,
  piątek: 5,
  sobota: 6,
  sobotę: 6,
  रविवार: 0,
  सोमवार: 1,
  मंगलवार: 2,
  बुधवार: 3,
  गुरुवार: 4,
  शुक्रवार: 5,
  शनिवार: 6,
};
const DAYS_FROM_TODAY: Record<string, (today: Date) => number> = {
  'this week': () => 0,
  'w tym tygodniu': () => 0,
  'next week': (today) => 7 - ((today.getDay() + 6) % 7),
  'w przyszłym tygodniu': (today) => 7 - ((today.getDay() + 6) % 7),
  'this weekend': (today) => (today.getDay() === 0 ? 0 : 6 - today.getDay()),
  'weekend': (today) => (today.getDay() === 0 ? 0 : 6 - today.getDay()),
  'w weekend': (today) => (today.getDay() === 0 ? 0 : 6 - today.getDay()),
};
const RELATIVE_DAYS: Record<string, number> = {
  'today': 0,
  'tonight': 0,
  'tomorrow': 1,
  'day after tomorrow': 2,
  'dzisiaj': 0,
  'dziś': 0,
  'dzis': 0,
  'jutro': 1,
  'pojutrze': 2,
  'heute': 0,
  'morgen': 1,
  'übermorgen': 2,
  'hoy': 0,
  'mañana': 1,
  'pasado mañana': 2,
  'आज': 0,
  'कल': 1,
  'परसों': 2,
};

const startOfDay = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const addDays = (date: Date, days: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const daysUntilWeekday = (today: Date, weekday: number): number =>
  (weekday - today.getDay() + 7) % 7;

const withoutTrailingTime = (text: string): string =>
  text.replace(TRAILING_TIME, '').trim() || text;

export const parseCalendarDay = (raw: string, now: Date): Date | null => {
  const text = withoutTrailingTime(raw.trim().toLowerCase());
  const today = startOfDay(now);
  if (text in RELATIVE_DAYS) return addDays(today, RELATIVE_DAYS[text]);
  if (text in DAYS_FROM_TODAY)
    return addDays(today, DAYS_FROM_TODAY[text](today));
  const weekday = WEEKDAY_NUMBERS[text.replace(WEEKDAY_PREFIX, '')];
  if (weekday !== undefined)
    return addDays(today, daysUntilWeekday(today, weekday));
  const iso = ISO_DAY.exec(text);
  if (!iso) return dayFromDescription(text);
  const day = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  return day.getDate() === Number(iso[3]) ? day : null;
};

export const parseCalendarStart = (raw: string, now: Date): Date | null => {
  const match = DAY_AND_TIME.exec(raw.trim());
  if (!match) return null;
  const [, dayText, hourText, minuteText, meridiem] = match;
  const day = parseCalendarDay(dayText, now);
  const clockHour = Number(hourText);
  const minute = Number(minuteText ?? 0);
  if (meridiem && (clockHour < 1 || clockHour > 12)) return null;
  const hour = !meridiem
    ? clockHour
    : (clockHour % 12) + (meridiem.toLowerCase() === 'pm' ? 12 : 0);
  if (!day || hour > 23 || minute > 59) return null;
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    hour,
    minute
  );
};

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const entryLine = (entry: CalendarEntry): string => {
  const place = entry.location ? ` (${entry.location})` : '';
  const when = entry.allDay
    ? 'all day'
    : `${clockTextOf(entry.start)}–${clockTextOf(entry.end)}`;
  return `- ${when}: ${entry.title}${place}`;
};

export const describeCalendar = (
  entries: CalendarEntry[],
  from: Date,
  days: number
): string => {
  const sorted = [...entries]
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .slice(0, MAX_LISTED_EVENTS);
  return Array.from({ length: days }, (_, offset) => {
    const day = addDays(from, offset);
    const onDay = sorted.filter(
      (entry) =>
        sameDay(entry.start, day) || (entry.start < day && entry.end > day)
    );
    return onDay.length === 0
      ? `${describeDay(day)}: no events`
      : `${describeDay(day)}:\n${onDay.map(entryLine).join('\n')}`;
  }).join('\n');
};

const NO_CALENDAR_ACCESS =
  'Error: Private Mind may not read the calendar. The user can allow it with the Open Settings button under this answer.';

const NO_CALENDAR_ACCESS_TO_ADD =
  'Error: Private Mind may not add events to the calendar. The user can allow calendar access with the Open Settings button under this answer.';

const readCalendarTool = (deps: CalendarToolDeps): ChatTool => ({
  label: 'Checked the calendar',
  kind: 'info',
  preview: (args) => stringArgument(args, 'date') ?? undefined,
  schema: {
    name: 'read_calendar',
    description: "List the user's calendar events.",
    parameters: {
      type: 'object',
      properties: {
        date: {
          type: 'string',
          description: "user's words, e.g. day after tomorrow",
        },
        days: { type: 'string', description: '1-14; 7 if no day asked' },
      },
      required: ['date'],
    },
  },
  execute: async (args) => {
    const raw = stringArgument(args, 'date') ?? 'today';
    const from = parseCalendarDay(raw, deps.now());
    if (!from)
      return `Error: "${raw}" is not a day word like tomorrow or a date like 2026-12-05.`;
    const days = Math.min(
      MAX_DAYS,
      Math.max(1, Math.round(Number(stringArgument(args, 'days') ?? 1)) || 1)
    );
    const entries = await deps.readEvents(from, addDays(from, days));
    if (entries === ACCESS_DENIED) {
      return needsAccess('calendar', NO_CALENDAR_ACCESS);
    }
    return describeCalendar(entries, from, days);
  },
});

const eventMinutesOf = (args: Record<string, unknown>): number | null => {
  const raw = stringArgument(args, 'minutes');
  if (!raw) return DEFAULT_EVENT_MINUTES;
  const minutes = Number(raw.replace(/\s*min.*$/i, ''));
  return Number.isFinite(minutes) && minutes > 0 && minutes <= MAX_EVENT_MINUTES
    ? minutes
    : null;
};

const newEntryOf = (
  args: Record<string, unknown>,
  now: Date
): NewCalendarEntry | { error: string } => {
  const title = stringArgument(args, 'title');
  const rawStart = stringArgument(args, 'start');
  if (!title || !rawStart) {
    return { error: missingEventDetails(title, rawStart) };
  }
  const start = parseCalendarStart(rawStart, now);
  if (!start) {
    return {
      error: `Error: no day and hour could be read from "${rawStart}". ${ASK_THE_USER}`,
    };
  }
  if (start.getTime() < now.getTime()) {
    return {
      error: `Error: "${rawStart}" is in the past; it is now ${describeDay(now)}, ${clockTextOf(now)}. If the user named the day, count it from today and call again; ask the user only if they did not.`,
    };
  }
  const minutes = eventMinutesOf(args);
  if (minutes === null) {
    return { error: 'Error: "minutes" must be a length up to 24 hours.' };
  }
  return {
    title,
    start,
    end: new Date(start.getTime() + minutes * MS_PER_MINUTE),
    location: stringArgument(args, 'location') ?? undefined,
  };
};

const missingEventDetails = (
  title: string | null,
  start: string | null
): string => {
  const missing = [
    !title && 'what the event is',
    !start && 'the day and hour',
  ].filter(Boolean);
  return `Error: add_calendar_event still needs ${missing.join(' and ')}. Ask the user for ${missing.length > 1 ? 'both' : 'it'} in one short question, without explaining formats, and add nothing until they answer.`;
};

const describeNewEntry = (entry: NewCalendarEntry): string =>
  [
    `${describeDay(entry.start)}, ${clockTextOf(entry.start)}–${clockTextOf(entry.end)}`,
    entry.title,
    entry.location,
  ]
    .filter(Boolean)
    .join(' · ');

const eventFormReply = (
  outcome: EventFormOutcome,
  entry: NewCalendarEntry
): string | ToolOutput => {
  switch (outcome) {
    case 'saved':
      return `Saved: the user added "${entry.title}" on ${describeNewEntry(entry)} to the calendar.`;
    case 'closed':
      return `Not saved: the user closed the calendar form without saving "${entry.title}".`;
    case 'unknown':
      return `Not saved yet: the calendar app opened "${entry.title}" on ${describeNewEntry(entry)}. Only the user can save it there; do not say it was added.`;
    case 'failed':
      return 'Failed: no calendar app could open the event.';
    case ACCESS_DENIED:
      return needsAccess('calendar', NO_CALENDAR_ACCESS_TO_ADD);
  }
};

const addEventTool = (deps: CalendarToolDeps): ChatTool => ({
  label: 'Calendar event',
  kind: 'action',
  preview: (args) => stringArgument(args, 'title') ?? undefined,
  schema: {
    name: 'add_calendar_event',
    description: "Add an event to the user's calendar.",
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        start: {
          type: 'string',
          description: 'day word or YYYY-MM-DD, then HH:MM',
        },
        minutes: { type: 'string', description: 'default 60' },
        location: { type: 'string' },
      },
      required: ['title', 'start'],
    },
  },
  saysWhatUserNeverSaid: (_args, userWords) =>
    userSaidATime(userWords) ? undefined : NO_TIME_GIVEN,
  confirmation: (args): ToolConfirmation => {
    const entry = newEntryOf(args, deps.now());
    if ('error' in entry) return entry;
    return {
      title: 'Add to calendar?',
      detail: describeNewEntry(entry),
      confirmLabel: 'Open calendar',
    };
  },
  execute: async (args) => {
    const entry = newEntryOf(args, deps.now());
    if ('error' in entry) return entry.error;
    return eventFormReply(await deps.addEvent(entry), entry);
  },
});

export const createCalendarTools = (deps: CalendarToolDeps): ChatTool[] => [
  readCalendarTool(deps),
  addEventTool(deps),
];
