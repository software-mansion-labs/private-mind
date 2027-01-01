import { NO_TIME_GIVEN, userSaidATime } from './userSaidATime';
import {
  needsAccess,
  type ChatTool,
  type ToolConfirmation,
  type ToolOutput,
} from './chatTools';
import { clockTextOf, dayFromDescription, describeDay } from './dateText';
import { ASK_THE_USER, stringArgument } from './toolArguments';
import { partOfDayIn, startsInPartOfDay, type PartOfDay } from './partOfDay';
import { foldForMatching } from '../queryTerms';
import { untrustedToolLine } from './untrustedToolText';

export interface CalendarEntry {
  id?: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location?: string;
  repeats?: boolean;
  readOnly?: boolean;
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

export interface EventChange {
  title: string;
  renamed: boolean;
  start: Date;
  end: Date;
}

export type EventChangeOutcome = 'saved' | 'failed' | typeof ACCESS_DENIED;

export interface CalendarToolDeps {
  now: () => Date;
  readEvents: (
    from: Date,
    to: Date
  ) => Promise<CalendarEntry[] | typeof ACCESS_DENIED>;
  addEvent: (entry: NewCalendarEntry) => Promise<EventFormOutcome>;
  updateEvent: (id: string, change: EventChange) => Promise<EventChangeOutcome>;
}

const MS_PER_MINUTE = 60_000;
const MAX_DAYS = 14;
const MAX_EVENT_MINUTES = 24 * 60;
const DEFAULT_EVENT_MINUTES = 60;
const MAX_LISTED_EVENTS = 40;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_AND_TIME =
  /^(.+?)[ T,]+(?:(?:o|at|um|godz\.?|a las|las)\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|de la tarde|de la noche|de la mañana)?(?:\s*uhr)?$/i;
const TRAILING_TIME =
  /[ ,]+(?:(?:o|at|um|godz\.?|a las|las)\s+)?\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|de la tarde|de la noche|de la mañana)?(?:\s*uhr)?$/i;
const WEEKDAY_PREFIX = /^(?:on|this|w|we|na|am|el|del)\s+/;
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
  sonntag: 0,
  montag: 1,
  dienstag: 2,
  mittwoch: 3,
  donnerstag: 4,
  freitag: 5,
  samstag: 6,
  domingo: 0,
  lunes: 1,
  martes: 2,
  miércoles: 3,
  jueves: 4,
  viernes: 5,
  sábado: 6,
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
  'dzisiejsze': 0,
  'dzisiejszy': 0,
  'dzisiejsza': 0,
  'dzisiejszego': 0,
  'jutrzejsze': 1,
  'jutrzejszy': 1,
  'jutrzejsza': 1,
  'jutrzejszego': 1,
  'pojutrzejsze': 2,
  'pojutrzejszy': 2,
  'pojutrzejsza': 2,
  'pojutrzejszego': 2,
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

const AFTER_NOON = new Set(['pm', 'de la tarde', 'de la noche']);

const clockOf = (
  hourText: string,
  minuteText: string | undefined,
  meridiem: string | undefined
): { hour: number; minute: number } | null => {
  const clockHour = Number(hourText);
  const minute = Number(minuteText ?? 0);
  if (meridiem && (clockHour < 1 || clockHour > 12)) return null;
  const hour = !meridiem
    ? clockHour
    : (clockHour % 12) + (AFTER_NOON.has(meridiem.toLowerCase()) ? 12 : 0);
  return hour > 23 || minute > 59 ? null : { hour, minute };
};

const atClock = (day: Date, hour: number, minute: number): Date =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);

export const parseCalendarStart = (raw: string, now: Date): Date | null => {
  const match = DAY_AND_TIME.exec(raw.trim());
  if (!match) return null;
  const [, dayText, hourText, minuteText, meridiem] = match;
  const day = parseCalendarDay(dayText, now);
  const clock = clockOf(hourText, minuteText, meridiem);
  return day && clock ? atClock(day, clock.hour, clock.minute) : null;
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

const NO_CALENDAR_ACCESS_TO_EDIT =
  'Error: Private Mind may not change the calendar. The user can allow calendar access with the Open Settings button under this answer.';

const NO_CALENDAR_ACCESS_TO_ADD =
  'Error: Private Mind may not add events to the calendar. The user can allow calendar access with the Open Settings button under this answer.';

const readCalendarTool = (deps: CalendarToolDeps): ChatTool => ({
  label: 'Checked the calendar',
  kind: 'info',
  readsPrivateData: true,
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
      return {
        content: `Not saved yet: the calendar app opened "${entry.title}" on ${describeNewEntry(entry)}. Only the user can save it there; do not say it was added.`,
        handoff: 'calendar',
      };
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

const CLOCK_ONLY =
  /^(?:(?:o|at|um|godz\.?|a las|las|to|na)\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|de la tarde|de la noche|de la mañana)?(?:\s*uhr)?$/i;
const NAME_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'mit',
  'der',
  'die',
  'das',
  'con',
  'los',
  'las',
  'del',
  'dla',
  'przy',
]);
const STEM_MIN_LETTERS = 4;
const STEM_SLACK_LETTERS = 2;

interface EventSearch {
  from: Date;
  days: number;
  part: PartOfDay | null;
  hour: number | null;
  name: string | null;
  where: string;
}

interface EventEdit {
  entry: CalendarEntry & { id: string };
  change: EventChange;
}

type EditFailure = { error: string; access?: 'calendar' };

const wordsOf = (text: string): string[] =>
  foldForMatching(text)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word.length >= 3 && !NAME_STOP_WORDS.has(word));

const sharesStem = (a: string, b: string): boolean => {
  const shorter = Math.min(a.length, b.length);
  let common = 0;
  while (common < shorter && a[common] === b[common]) common += 1;
  return (
    common === shorter ||
    common >= Math.max(STEM_MIN_LETTERS, shorter - STEM_SLACK_LETTERS)
  );
};

const titleMatches = (title: string, name: string): boolean => {
  const titleWords = wordsOf(title);
  return wordsOf(name).some((word) =>
    titleWords.some((titleWord) => sharesStem(word, titleWord))
  );
};

const searchWindowOf = (
  text: string,
  now: Date
): Omit<EventSearch, 'name'> | null => {
  const { part, rest } = partOfDayIn(text);
  const start = rest ? parseCalendarStart(rest, now) : null;
  const day = rest
    ? (start ?? parseCalendarDay(rest, now))
    : part && startOfDay(now);
  if (!day) return null;
  const where = [
    `on ${describeDay(day)}`,
    start && `at ${clockTextOf(start)}`,
    part?.name,
  ]
    .filter(Boolean)
    .join(' ');
  return {
    from: startOfDay(day),
    days: 1,
    part,
    hour: start ? start.getHours() : null,
    where,
  };
};

const withPartOfDayFromName = (
  window: Omit<EventSearch, 'name'>,
  name: string | null
): EventSearch => {
  if (!name || window.part || window.hour !== null) return { ...window, name };
  const { part, rest } = partOfDayIn(name);
  if (!part) return { ...window, name };
  return {
    ...window,
    part,
    name: rest || null,
    where: `${window.where} ${part.name}`,
  };
};

const TRAILING_PUNCTUATION = /(?:[\s.,!?;:]*\([^)]*\))?[\s.,!?;:]*$/;
const POSSESSIVE = /['’]s$/;

const CLOCK_RANGE = /(\d{1,2}[:.]\d{2})\s*[–-]\s*\d{1,2}[:.]\d{2}/;

const editArgument = (
  args: Record<string, unknown>,
  key: string
): string | null =>
  stringArgument(args, key)
    ?.replace(CLOCK_RANGE, '$1')
    .replace(TRAILING_PUNCTUATION, '') || null;

const windowWithin = (
  text: string,
  now: Date
): { window: Omit<EventSearch, 'name'>; rest: string } | null => {
  const whole = searchWindowOf(text, now);
  if (whole) return { window: whole, rest: '' };
  const words = text.split(/\s+/);
  for (const [index, word] of words.entries()) {
    const window = searchWindowOf(word.replace(POSSESSIVE, ''), now);
    if (window) {
      const rest = words.filter((_, other) => other !== index).join(' ');
      return { window, rest };
    }
  }
  return null;
};

const LISTED_EVENT =
  /^[-•*]?\s*(\d{1,2}[:.]\d{2})(?:\s*[–-]\s*\d{1,2}[:.]\d{2})?\s*:\s*(.+)$/;

type MoveToKind = 'time' | 'listed-slot' | 'event-name';

interface EditArgs {
  args: Record<string, unknown>;
  moveTo: MoveToKind;
}

const listedEventOf = (
  text: string | null
): { clock: string; name: string } | null => {
  const match = text ? LISTED_EVENT.exec(text.trim()) : null;
  return match ? { clock: match[1], name: match[2].trim() } : null;
};

const MOVE_ARROW = /\s*(?:->|→|=>|⟶)\s*/;

const targetAfterArrow = (text: string | null): string | null =>
  text ? (text.split(MOVE_ARROW).at(-1)?.trim() ?? null) || null : null;

const namesATime = (text: string, now: Date): boolean =>
  CLOCK_ONLY.test(text) || !!windowWithin(text, now);

const canonicalEditArgs = (
  args: Record<string, unknown>,
  now: Date
): EditArgs => {
  const event = stringArgument(args, 'event');
  const currently = stringArgument(args, 'currently');
  const moveTo = targetAfterArrow(stringArgument(args, 'move_to'));
  const listedEvent = listedEventOf(event);
  const listedNow = listedEventOf(currently);
  const listedMove = listedEventOf(moveTo);
  const canonical: Record<string, unknown> = {
    ...args,
    event: listedEvent?.name ?? event ?? listedNow?.name ?? listedMove?.name,
    currently: listedNow?.clock ?? currently ?? listedEvent?.clock,
    move_to: listedMove?.clock ?? moveTo,
  };
  if (listedMove) return { args: canonical, moveTo: 'listed-slot' };
  const movedName = moveTo?.replace(TRAILING_PUNCTUATION, '');
  if (movedName && !canonical.event && !namesATime(movedName, now)) {
    return {
      args: { ...canonical, event: movedName, move_to: undefined },
      moveTo: 'event-name',
    };
  }
  return { args: canonical, moveTo: 'time' };
};

const searchAtClock = (
  clock: { hour: number; minute: number },
  name: string | null,
  now: Date
): EventSearch => ({
  from: startOfDay(now),
  days: MAX_DAYS,
  part: null,
  hour: clock.hour,
  name,
  where: `at ${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}${name ? ` named "${name}"` : ''} in the next ${MAX_DAYS} days`,
});

const searchByName = (name: string, now: Date): EventSearch => ({
  from: startOfDay(now),
  days: MAX_DAYS,
  part: null,
  hour: null,
  name,
  where: `named "${name}" in the next ${MAX_DAYS} days`,
});

const eventSearchOf = (
  args: Record<string, unknown>,
  now: Date
): EventSearch | EditFailure => {
  const name = editArgument(args, 'event');
  const when = editArgument(args, 'currently');
  if (when) {
    const clockOnly = CLOCK_ONLY.exec(when.trim());
    const clock = clockOnly
      ? clockOf(clockOnly[1], clockOnly[2], clockOnly[3])
      : null;
    if (clock) return searchAtClock(clock, name, now);
    const found = windowWithin(when, now);
    if (!found) return searchByName(name ?? when, now);
    const words = [name, found.rest].filter(Boolean).join(' ');
    return withPartOfDayFromName(found.window, words || null);
  }
  if (!name) {
    const moveTo = editArgument(args, 'move_to');
    return {
      error:
        moveTo && !windowWithin(moveTo, now) && !CLOCK_ONLY.test(moveTo)
          ? `Error: move_to "${moveTo}" is no day or hour. If it is the event's name, pass it as event and ask the user where to move it.`
          : `Error: edit_calendar_event needs the event's name or when it is. ${ASK_THE_USER}`,
    };
  }
  const found = windowWithin(name, now);
  return found
    ? withPartOfDayFromName(found.window, found.rest || null)
    : searchByName(name, now);
};

const isInSearch =
  (search: EventSearch) =>
  (entry: CalendarEntry): boolean =>
    (!search.part || startsInPartOfDay(entry.start, search.part)) &&
    (search.hour === null || entry.start.getHours() === search.hour);

const candidatesOf = (
  entries: CalendarEntry[],
  search: EventSearch
): CalendarEntry[] => {
  const inWindow = entries.filter(isInSearch(search));
  if (!search.name) return inWindow;
  const named = inWindow.filter((entry) =>
    titleMatches(entry.title, search.name!)
  );
  return named.length > 0 || search.days > 1 ? named : inWindow;
};

const candidateLine = (entry: CalendarEntry): string =>
  `- ${describeDay(entry.start)}, ${entryLine(entry).slice(2)}`;

const sortedByStart = (entries: CalendarEntry[]) =>
  [...entries].sort((a, b) => a.start.getTime() - b.start.getTime());

const noEventFound = (entries: CalendarEntry[], search: EventSearch) => {
  const dayList =
    search.days === 1 && entries.length > 0
      ? `\nThat day has:\n${sortedByStart(entries).map(entryLine).join('\n')}`
      : '';
  return `Error: no event found ${search.where}.${dayList}\nTell the user and ask which event they mean; change nothing.`;
};

const newStartOf = (
  raw: string,
  entry: CalendarEntry,
  now: Date
): Date | null => {
  const full = parseCalendarStart(raw, now);
  if (full) return full;
  const clockOnly = CLOCK_ONLY.exec(raw.trim());
  if (clockOnly) {
    const clock = clockOf(clockOnly[1], clockOnly[2], clockOnly[3]);
    return clock ? atClock(entry.start, clock.hour, clock.minute) : null;
  }
  const day = parseCalendarDay(raw, now);
  return day
    ? atClock(day, entry.start.getHours(), entry.start.getMinutes())
    : null;
};

const namesAClock = (raw: string): boolean =>
  DAY_AND_TIME.test(raw.trim()) || CLOCK_ONLY.test(raw.trim());

const slotOf = (start: Date, end: Date): string =>
  `${describeDay(start)}, ${clockTextOf(start)}–${clockTextOf(end)}`;

const changeOf = (
  entry: CalendarEntry,
  args: Record<string, unknown>,
  now: Date,
  moveTo: MoveToKind = 'time'
): EventChange | EditFailure => {
  const rawStart = editArgument(args, 'move_to');
  const newTitle = stringArgument(args, 'rename_to');
  if (moveTo === 'event-name' && !newTitle) {
    return {
      error: `Error: move_to held "${entry.title}", the event's name, not a time. Call again with event "${entry.title}" and move_to set to the new day or hour the user asked for; if they named none, ask them where to move it.`,
    };
  }
  if (!rawStart && !newTitle) {
    return {
      error:
        'Error: edit_calendar_event needs what to change: where to move it (move_to) or the new name (rename_to). Ask the user what to change.',
    };
  }
  if (rawStart && entry.allDay) {
    return {
      error: `Error: "${entry.title}" is an all-day event; only its name can be changed here. Tell the user to move it in their calendar app.`,
    };
  }
  const start = rawStart ? newStartOf(rawStart, entry, now) : entry.start;
  if (!start) {
    return {
      error: `Error: no day or hour could be read from "${rawStart}". ${ASK_THE_USER}`,
    };
  }
  if (rawStart && start.getTime() < now.getTime()) {
    return {
      error: `Error: "${rawStart}" is in the past; it is now ${describeDay(now)}, ${clockTextOf(now)}. If the user named the day, count it from today and call again; ask the user only if they did not.`,
    };
  }
  if (
    moveTo === 'listed-slot' &&
    !newTitle &&
    start.getTime() === entry.start.getTime()
  ) {
    return {
      error: `Error: move_to "${rawStart}" is where "${entry.title}" is now (${slotOf(entry.start, entry.end)}), not where to move it. Call again with move_to set to the new day or hour the user asked for; if they named none, ask them where to move it.`,
    };
  }
  const length = entry.end.getTime() - entry.start.getTime();
  const title = newTitle ?? entry.title;
  if (title === entry.title && start.getTime() === entry.start.getTime()) {
    return {
      error: `Error: "${entry.title}" is already on ${slotOf(entry.start, entry.end)}; nothing to change.`,
    };
  }
  return {
    title,
    renamed: title !== entry.title,
    start,
    end: new Date(start.getTime() + length),
  };
};

const editOf = async (
  rawArgs: Record<string, unknown>,
  deps: CalendarToolDeps
): Promise<EventEdit | EditFailure> => {
  const now = deps.now();
  const { args, moveTo } = canonicalEditArgs(rawArgs, now);
  const search = eventSearchOf(args, now);
  if ('error' in search) return search;
  const entries = await deps.readEvents(
    search.from,
    addDays(search.from, search.days)
  );
  if (entries === ACCESS_DENIED) {
    return { error: NO_CALENDAR_ACCESS_TO_EDIT, access: 'calendar' };
  }
  const candidates = candidatesOf(entries, search);
  if (candidates.length === 0) return { error: noEventFound(entries, search) };
  if (candidates.length > 1) {
    return {
      error: `Error: ${candidates.length} events match ${search.where}:\n${sortedByStart(candidates).map(candidateLine).join('\n')}\nAsk the user which one they mean; change nothing yet.`,
    };
  }
  const [entry] = candidates;
  if (entry.repeats) {
    return {
      error: `Error: "${entry.title}" repeats, and changing it here would change every repeat. Tell the user to change it in their calendar app.`,
    };
  }
  if (entry.readOnly || !entry.id) {
    return {
      error: `Error: "${entry.title}" is in a calendar Private Mind cannot change. Tell the user to change it in their calendar app.`,
    };
  }
  const change = changeOf(entry, args, now, moveTo);
  if ('error' in change) return change;
  return { entry: { ...entry, id: entry.id }, change };
};

const describeEdit = ({ entry, change }: EventEdit): string => {
  const before = slotOf(entry.start, entry.end);
  const after = slotOf(change.start, change.end);
  return [
    change.title === entry.title
      ? entry.title
      : `"${entry.title}" → "${change.title}"`,
    before === after ? before : `${before} → ${after}`,
  ].join('\n');
};

const editReply = (
  outcome: EventChangeOutcome,
  edit: EventEdit
): string | ToolOutput => {
  switch (outcome) {
    case 'saved':
      return `Done: "${edit.change.title}" is now on ${slotOf(edit.change.start, edit.change.end)} (was "${edit.entry.title}" on ${slotOf(edit.entry.start, edit.entry.end)}).`;
    case 'failed':
      return `Failed: the calendar did not accept the change to "${edit.entry.title}".`;
    case ACCESS_DENIED:
      return needsAccess('calendar', NO_CALENDAR_ACCESS_TO_EDIT);
  }
};

const namedWordsOf = (args: Record<string, unknown>, now: Date): string[] => {
  const name = editArgument(args, 'event');
  const when = editArgument(args, 'currently');
  const found = when ? windowWithin(when, now) : null;
  const whenWords = found ? found.rest : when;
  return [name, whenWords].filter(
    (words): words is string => !!words && wordsOf(words).length > 0
  );
};

const nameNotSaid = (name: string) =>
  `Error: the user did not name "${name}". Find the event only by when it is (currently), or ask the user which event they mean.`;

const NO_HOUR_GIVEN =
  'Error: the user has not said an hour. Pass only the new day in move_to to keep the event at its hour, or ask the user for the hour.';

const editEventTool = (deps: CalendarToolDeps): ChatTool => ({
  label: 'Calendar change',
  kind: 'action',
  preview: (args) =>
    stringArgument(args, 'event') ??
    stringArgument(args, 'currently') ??
    undefined,
  schema: {
    name: 'edit_calendar_event',
    description: 'Move or rename a calendar event.',
    parameters: {
      type: 'object',
      properties: {
        event: { type: 'string' },
        currently: { type: 'string' },
        move_to: { type: 'string' },
        rename_to: { type: 'string' },
      },
      required: [],
    },
  },
  saysWhatUserNeverSaid: (rawArgs, userWords, shownToUser = '') => {
    const { args } = canonicalEditArgs(rawArgs, deps.now());
    const unsaid = namedWordsOf(args, deps.now()).find(
      (words) =>
        !titleMatches(userWords, words) && !titleMatches(shownToUser, words)
    );
    if (unsaid) return nameNotSaid(unsaid);
    const rawStart = editArgument(args, 'move_to');
    return rawStart && namesAClock(rawStart) && !userSaidATime(userWords)
      ? NO_HOUR_GIVEN
      : undefined;
  },
  confirmation: async (args): Promise<ToolConfirmation> => {
    const edit = await editOf(args, deps);
    if ('error' in edit) return edit;
    return {
      title: 'Change the event?',
      detail: describeEdit(edit),
      confirmLabel: 'Change',
    };
  },
  execute: async (args) => {
    const edit = await editOf(args, deps);
    if ('error' in edit) {
      return edit.access ? needsAccess(edit.access, edit.error) : edit.error;
    }
    return editReply(await deps.updateEvent(edit.entry.id, edit.change), edit);
  },
});

const withCleanText = (entry: CalendarEntry): CalendarEntry => ({
  ...entry,
  title: untrustedToolLine(entry.title),
  location: entry.location && untrustedToolLine(entry.location),
});

const readingCleanEntries = (deps: CalendarToolDeps): CalendarToolDeps => ({
  ...deps,
  readEvents: async (from, to) => {
    const entries = await deps.readEvents(from, to);
    return entries === ACCESS_DENIED ? entries : entries.map(withCleanText);
  },
});

export const createCalendarTools = (deps: CalendarToolDeps): ChatTool[] => {
  const cleanDeps = readingCleanEntries(deps);
  return [
    readCalendarTool(cleanDeps),
    addEventTool(cleanDeps),
    editEventTool(cleanDeps),
  ];
};
