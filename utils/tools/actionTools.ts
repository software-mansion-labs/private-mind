import type { LaunchOutcome } from '../../modules/phone-controls';
import { parseCalendarStart } from './calendarTools';
import { NO_TIME_GIVEN, userSaidATime } from './userSaidATime';
import type { ChatTool, ToolConfirmation, ToolOutput } from './chatTools';
import { clockTextOf, describeDay } from './dateText';
import {
  clippedText,
  missingArgument,
  previewText,
  stringArgument,
} from './toolArguments';

export interface ClockActions {
  setTimer: (seconds: number, label: string) => Promise<boolean>;
  setAlarm: (hour: number, minute: number, label: string) => Promise<boolean>;
  dismissAlarm: (hour: number, minute: number) => Promise<boolean>;
  lastAlarmSet?: () => ClockTime | null;
}

export interface ActionToolDeps {
  copyText: (text: string) => Promise<void>;
  openUrl: (url: string) => Promise<boolean>;
  openMap: (place: string) => Promise<LaunchOutcome>;
  clock?: ClockActions;
  clockExists?: boolean;
  clockName?: string;
  noClockReason?: string;
  removalFailsOnlyWithoutAnAlarm?: boolean;
  now?: () => Date;
}

export const CANCELLED_PREFIX = 'Cancelled:';

const SECONDS_PER_MINUTE = 60;
const ALARM_HORIZON_MS = 24 * 60 * 60 * 1000;
const MAX_TIMER_MINUTES = 24 * 60;
const HOURS_PER_HALF_DAY = 12;
const COPY_MAX_CHARS = 5000;
const PREVIEW_MAX_CHARS = 120;
const LINK_PREVIEW_MAX_CHARS = 160;
const LINK_HOST = /^https?:\/\/([^/?#]+)/i;

const linkPreview = (url: string): string => {
  if (url.length <= LINK_PREVIEW_MAX_CHARS) return url;
  const host = url.match(LINK_HOST)?.[1];
  const preview = previewText(url, LINK_PREVIEW_MAX_CHARS);
  return host ? `${host}\n${preview}` : preview;
};
const DEFAULT_TIMER_LABEL = 'Timer';
const PLAIN_ALARM_LABEL = 'Alarm';
const NOTES_NAMING_NO_TASK =
  /^(?:alarm|budzik|pobudka|wake[ -]?up|wecker|alarma|reminder|przypomnienie)$/i;

const MERIDIEM_TIME = /^(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)$/i;
const WEB_ADDRESS = /^https?:\/\/[^\s/?#]+\.[^\s/?#]+\S*$/i;
const TWENTY_FOUR_HOUR_TIME = /^(\d{1,2})[:.h](\d{2})$/i;

export interface ClockTime {
  hour: number;
  minute: number;
}

const isValidTime = ({ hour, minute }: ClockTime) =>
  hour >= 0 && hour < 24 && minute >= 0 && minute < 60;

const meridiemHour = (hour: number, meridiem: string): number => {
  const isPm = meridiem.toLowerCase().startsWith('p');
  const base = hour % HOURS_PER_HALF_DAY;
  return isPm ? base + HOURS_PER_HALF_DAY : base;
};

export const parseClockTime = (raw: string): ClockTime | null => {
  const text = raw.trim();
  const meridiem = MERIDIEM_TIME.exec(text);
  if (meridiem) {
    const time = {
      hour: meridiemHour(Number(meridiem[1]), meridiem[3]),
      minute: Number(meridiem[2] ?? 0),
    };
    return Number(meridiem[1]) <= HOURS_PER_HALF_DAY && isValidTime(time)
      ? time
      : null;
  }
  const twentyFour = TWENTY_FOUR_HOUR_TIME.exec(text);
  if (!twentyFour) return null;
  const time = { hour: Number(twentyFour[1]), minute: Number(twentyFour[2]) };
  return isValidTime(time) ? time : null;
};

export const parseTimerMinutes = (raw: string): number | null => {
  const value = Number(
    raw
      .trim()
      .replace(',', '.')
      .replace(/\s*min.*$/i, '')
  );
  if (!Number.isFinite(value) || value <= 0 || value > MAX_TIMER_MINUTES) {
    return null;
  }
  return value;
};

const formatMinutes = (minutes: number): string => {
  if (minutes < 1) return `${Math.round(minutes * SECONDS_PER_MINUTE)} s`;
  const whole = Math.floor(minutes);
  const seconds = Math.round((minutes - whole) * SECONDS_PER_MINUTE);
  return seconds === 0 ? `${whole} min` : `${whole} min ${seconds} s`;
};

export const normalizeLink = (raw: string): string | null => {
  const text = raw.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text)
    ? text
    : `https://${text}`;
  return WEB_ADDRESS.test(withScheme) ? withScheme : null;
};

const NO_CLOCK_APP =
  'This phone has no Clock app that takes timers or alarms, so nothing was set. Say so in one sentence and suggest setting it in their own clock app.';

const outcome = (done: boolean, success: string, failure: string) =>
  done ? `Done: ${success}` : `Failed: ${failure}`;

const DEFAULT_CLOCK_NAME = 'the Clock app';

const clockOf = (deps: ActionToolDeps) => ({
  clock: deps.clock,
  name: deps.clockName ?? DEFAULT_CLOCK_NAME,
  missing: deps.noClockReason ?? NO_CLOCK_APP,
});

const timerTool = (deps: ActionToolDeps): ChatTool => {
  const { clock, name, missing } = clockOf(deps);
  return {
    label: 'Timer',
    kind: 'action',
    schema: {
      name: 'set_timer',
      description: 'Start a countdown timer in the Clock app.',
      parameters: {
        type: 'object',
        properties: {
          minutes: { type: 'string', description: 'e.g. 10 or 1.5' },
          label: { type: 'string' },
        },
        required: ['minutes'],
      },
    },
    confirmation: (args): ToolConfirmation => {
      if (!clock) return { error: missing };
      const raw = stringArgument(args, 'minutes');
      if (!raw) return { error: missingArgument('set_timer', 'minutes') };
      const minutes = parseTimerMinutes(raw);
      if (minutes === null) {
        return {
          error: `Error: "${raw}" is not a timer length up to 24 hours.`,
        };
      }
      const label = stringArgument(args, 'label');
      return {
        title: 'Start a timer?',
        detail: [formatMinutes(minutes), label].filter(Boolean).join(' · '),
        confirmLabel: 'Start timer',
      };
    },
    execute: async (args) => {
      if (!clock) return missing;
      const minutes = parseTimerMinutes(stringArgument(args, 'minutes') ?? '');
      if (minutes === null) return missingArgument('set_timer', 'minutes');
      const label = stringArgument(args, 'label') ?? DEFAULT_TIMER_LABEL;
      const started = await clock.setTimer(
        Math.max(1, Math.round(minutes * SECONDS_PER_MINUTE)),
        label
      );
      return outcome(
        started,
        `a ${formatMinutes(minutes)} timer "${label}" is running in ${name}.`,
        `${name} did not accept the timer.`
      );
    },
  };
};

const nextOccurrence = ({ hour, minute }: ClockTime, now: Date): Date => {
  const today = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hour,
    minute
  );
  return today > now
    ? today
    : new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() + 1,
        hour,
        minute
      );
};

const ringMomentOf = (raw: string, now: Date): Date | null => {
  const time = parseClockTime(raw);
  return time ? nextOccurrence(time, now) : parseCalendarStart(raw, now);
};

const describeRingMoment = (moment: Date) =>
  `${clockTextOf(moment)} on ${describeDay(moment)}`;

const alarmTooFarAhead = (moment: Date) =>
  `Error: no alarm was set. An alarm can be set at most 24 hours ahead, and ${describeRingMoment(moment)} is further away. Tell the user exactly that, and that they can ask again within 24 hours of that time or have it saved as a calendar event instead.`;

type ReminderPlan =
  { moment: Date; text: string; remindsOfATask: boolean } | { error: string };

const taskNamedBy = (args: Record<string, unknown>): string | undefined => {
  const note = stringArgument(args, 'text')?.trim();
  return note && !NOTES_NAMING_NO_TASK.test(note) ? note : undefined;
};

const planReminder = (
  args: Record<string, unknown>,
  now: Date
): ReminderPlan => {
  const raw = stringArgument(args, 'time');
  if (!raw) return { error: missingArgument('set_reminder', 'time') };
  const moment = ringMomentOf(raw, now);
  if (!moment) return { error: `Error: "${raw}" is not a time like 18:30.` };
  if (moment <= now)
    return {
      error: `Error: ${describeRingMoment(moment)} has already passed.`,
    };
  if (moment.getTime() - now.getTime() > ALARM_HORIZON_MS)
    return {
      error: alarmTooFarAhead(moment),
    };
  const task = taskNamedBy(args);
  return {
    moment,
    text: task ?? PLAIN_ALARM_LABEL,
    remindsOfATask: task !== undefined,
  };
};

const reminderTool = (deps: ActionToolDeps): ChatTool => {
  const now = deps.now ?? (() => new Date());
  const { clock, name, missing } = clockOf(deps);
  return {
    label: 'Reminder',
    labelFor: (args) => (taskNamedBy(args) ? 'Reminder' : PLAIN_ALARM_LABEL),
    preview: (args) =>
      taskNamedBy(args)
        ? undefined
        : (stringArgument(args, 'time') ?? undefined),
    kind: 'action',
    schema: {
      name: 'set_reminder',
      description: 'Set a Clock alarm, within 24 hours.',
      parameters: {
        type: 'object',
        properties: {
          time: { type: 'string', description: 'HH:MM or YYYY-MM-DD HH:MM' },
          text: { type: 'string', description: 'optional note' },
        },
        required: ['time'],
      },
    },
    saysWhatUserNeverSaid: (_args, userWords) =>
      userSaidATime(userWords) ? undefined : NO_TIME_GIVEN,
    confirmation: (args): ToolConfirmation => {
      if (!clock) return { error: missing };
      const plan = planReminder(args, now());
      if ('error' in plan) return plan;
      const when = `${clockTextOf(plan.moment)}, ${describeDay(plan.moment)}`;
      if (!plan.remindsOfATask) {
        return {
          title: 'Set an alarm?',
          detail: when,
          confirmLabel: 'Set alarm',
        };
      }
      return {
        title: 'Set a reminder?',
        detail: `${when} · ${plan.text}`,
        confirmLabel: 'Set reminder',
      };
    },
    execute: async (args) => {
      if (!clock) return missing;
      const plan = planReminder(args, now());
      if ('error' in plan) return plan.error;
      const set = await clock.setAlarm(
        plan.moment.getHours(),
        plan.moment.getMinutes(),
        plan.text
      );
      return outcome(
        set,
        plan.remindsOfATask
          ? `an alarm "${plan.text}" will ring at ${describeRingMoment(plan.moment)} in ${name}.`
          : `an alarm will ring at ${describeRingMoment(plan.moment)} in ${name}.`,
        `${name} did not accept the alarm.`
      );
    },
  };
};

const alarmTimeOf = (
  args: Record<string, unknown>,
  clock: ClockActions
): ClockTime | { error: string } => {
  const raw = stringArgument(args, 'time');
  if (!raw) {
    return (
      clock.lastAlarmSet?.() ?? {
        error: missingArgument('remove_alarm', 'time'),
      }
    );
  }
  return (
    parseClockTime(raw) ?? {
      error: `Error: "${raw}" is not a time like 16:00.`,
    }
  );
};

const clockTextOfTime = ({ hour, minute }: ClockTime) =>
  `${hour}:${String(minute).padStart(2, '0')}`;

const removeAlarmTool = (deps: ActionToolDeps): ChatTool => {
  const { clock, name, missing } = clockOf(deps);
  return {
    label: 'Alarm removed',
    kind: 'action',
    schema: {
      name: 'remove_alarm',
      description:
        'Remove a Clock alarm. Leave out the time for the alarm set last.',
      parameters: {
        type: 'object',
        properties: { time: { type: 'string', description: 'HH:MM' } },
        required: [],
      },
    },
    saysWhatUserNeverSaid: (args, userWords) =>
      !stringArgument(args, 'time') || userSaidATime(userWords)
        ? undefined
        : NO_TIME_GIVEN,
    confirmation: (args): ToolConfirmation => {
      if (!clock) return { error: missing };
      const time = alarmTimeOf(args, clock);
      if ('error' in time) return time;
      return {
        title: 'Remove the alarm?',
        detail: clockTextOfTime(time),
        confirmLabel: 'Remove alarm',
      };
    },
    execute: async (args) => {
      if (!clock) return missing;
      const time = alarmTimeOf(args, clock);
      if ('error' in time) return time.error;
      return outcome(
        await clock.dismissAlarm(time.hour, time.minute),
        `${name} removed the ${clockTextOfTime(time)} alarm.`,
        deps.removalFailsOnlyWithoutAnAlarm
          ? `there is no ${clockTextOfTime(time)} alarm in ${name}, so nothing was removed.`
          : `${name} did not take the request to remove the alarm.`
      );
    },
  };
};

const copyTool = (deps: ActionToolDeps): ChatTool => ({
  label: 'Copy',
  kind: 'action',
  schema: {
    name: 'copy_to_clipboard',
    description: 'Copy text to the clipboard.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
  },
  confirmation: (args): ToolConfirmation => {
    const text = stringArgument(args, 'text');
    if (!text) return { error: missingArgument('copy_to_clipboard', 'text') };
    return {
      title: 'Copy to clipboard?',
      detail: previewText(text, PREVIEW_MAX_CHARS),
      confirmLabel: 'Copy',
    };
  },
  execute: async (args) => {
    const text = stringArgument(args, 'text');
    if (!text) return missingArgument('copy_to_clipboard', 'text');
    await deps.copyText(clippedText(text, COPY_MAX_CHARS));
    return 'Done: the text is on the clipboard.';
  },
});

const openLinkTool = (deps: ActionToolDeps): ChatTool => ({
  label: 'Open link',
  kind: 'action',
  schema: {
    name: 'open_link',
    description: 'Open a web address in the browser.',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string' } },
      required: ['url'],
    },
  },
  confirmation: (args): ToolConfirmation => {
    const raw = stringArgument(args, 'url');
    if (!raw) return { error: missingArgument('open_link', 'url') };
    const url = normalizeLink(raw);
    if (!url) return { error: `Error: "${raw}" is not a web address.` };
    return {
      title: 'Open this link?',
      detail: linkPreview(url),
      confirmLabel: 'Open',
    };
  },
  execute: async (args) => {
    const url = normalizeLink(stringArgument(args, 'url') ?? '');
    if (!url) return missingArgument('open_link', 'url');
    return outcome(
      await deps.openUrl(url),
      `opened ${url}.`,
      `no app could open ${url}.`
    );
  },
});

const describeMapOutcome = (
  result: LaunchOutcome,
  place: string
): string | ToolOutput => {
  if (result === 'launched') {
    return {
      content: `Done: showing "${place}" in the maps app.`,
      handoff: 'map',
    };
  }
  if (result === 'choosing-app') {
    return {
      content: `Not shown yet: Android asked the user which app should show "${place}". Tell them to pick one.`,
      handoff: 'map-choice',
    };
  }
  return 'Failed: no maps app could open it.';
};

const openMapTool = (deps: ActionToolDeps): ChatTool => ({
  label: 'Open map',
  kind: 'action',
  schema: {
    name: 'open_map',
    description:
      'Show a place, an address or the nearest kind of place (e.g. pharmacy) in the maps app.',
    parameters: {
      type: 'object',
      properties: { place: { type: 'string' } },
      required: ['place'],
    },
  },
  confirmation: (args): ToolConfirmation => {
    const place = stringArgument(args, 'place');
    if (!place) return { error: missingArgument('open_map', 'place') };
    return { title: 'Open in Maps?', detail: place, confirmLabel: 'Open Maps' };
  },
  execute: async (args) => {
    const place = stringArgument(args, 'place');
    if (!place) return missingArgument('open_map', 'place');
    return describeMapOutcome(await deps.openMap(place), place);
  },
});

export const createActionTools = (deps: ActionToolDeps): ChatTool[] => [
  ...(deps.clockExists === false
    ? []
    : [
        timerTool(deps),
        reminderTool(deps),
        ...(deps.clock ? [removeAlarmTool(deps)] : []),
      ]),
  copyTool(deps),
  openLinkTool(deps),
  openMapTool(deps),
];
