import {
  createActionTools,
  normalizeLink,
  parseClockTime,
  parseTimerMinutes,
  type ActionToolDeps,
} from '../utils/tools/actionTools';
import type { LaunchOutcome } from '../modules/phone-controls';
import type { ChatTool } from '../utils/tools/chatTools';
import { NO_TIME_GIVEN } from '../utils/tools/userSaidATime';

const MONDAY_AFTERNOON = new Date(2026, 11, 7, 16, 35);

const makeDeps = (overrides: Partial<ActionToolDeps> = {}) => {
  const deps = {
    copyText: jest.fn(async () => {}),
    openUrl: jest.fn(async () => true),
    openMap: jest.fn(async (): Promise<LaunchOutcome> => 'launched'),
    clock: {
      setTimer: jest.fn(async () => true),
      setAlarm: jest.fn(async () => true),
      dismissAlarm: jest.fn(async () => true),
    },
    now: () => MONDAY_AFTERNOON,
    ...overrides,
  };
  return deps;
};

const toolNamed = (tools: ChatTool[], name: string) =>
  tools.find((tool) => tool.schema.name === name)!;

describe('parseClockTime', () => {
  it.each([
    ['18:30', { hour: 18, minute: 30 }],
    ['7:05', { hour: 7, minute: 5 }],
    ['19.45', { hour: 19, minute: 45 }],
    ['7 pm', { hour: 19, minute: 0 }],
    ['7:30 a.m.', { hour: 7, minute: 30 }],
    ['12 am', { hour: 0, minute: 0 }],
    ['12:15 PM', { hour: 12, minute: 15 }],
  ])('reads %s', (raw, expected) => {
    expect(parseClockTime(raw)).toEqual(expected);
  });

  it.each(['25:00', '18:75', '13 pm', 'tomorrow', ''])('rejects %s', (raw) => {
    expect(parseClockTime(raw)).toBeNull();
  });
});

describe('parseTimerMinutes', () => {
  it('reads whole, decimal and labelled minutes', () => {
    expect(parseTimerMinutes('10')).toBe(10);
    expect(parseTimerMinutes('1,5')).toBe(1.5);
    expect(parseTimerMinutes('15 minutes')).toBe(15);
  });

  it('rejects zero, negative and more than a day', () => {
    expect(parseTimerMinutes('0')).toBeNull();
    expect(parseTimerMinutes('-3')).toBeNull();
    expect(parseTimerMinutes('1441')).toBeNull();
  });
});

describe('normalizeLink', () => {
  it('adds https to a bare domain', () => {
    expect(normalizeLink('swmansion.com')).toBe('https://swmansion.com');
  });

  it('keeps a full web address', () => {
    expect(normalizeLink('http://example.org/a?b=1')).toBe(
      'http://example.org/a?b=1'
    );
  });

  it.each([
    'javascript:alert(1)',
    'intent://scan',
    'file:///etc/hosts',
    'not a link',
  ])('refuses %s', (raw) => {
    expect(normalizeLink(raw)).toBeNull();
  });
});

describe('action tools', () => {
  it('tells the model there is no Clock app instead of asking the user', async () => {
    const tools = createActionTools(makeDeps({ clock: undefined }));
    const timer = toolNamed(tools, 'set_timer');
    const reminder = toolNamed(tools, 'set_reminder');
    expect(await timer.confirmation!({ minutes: '5' })).toEqual({
      error: expect.stringMatching(/no Clock app/),
    });
    expect(
      await reminder.confirmation!({ time: '18:30', text: 'call mom' })
    ).toEqual({ error: expect.stringMatching(/no Clock app/) });
  });

  it('needs a confirmation for every action', () => {
    for (const tool of createActionTools(makeDeps())) {
      expect(tool.kind).toBe('action');
      expect(tool.confirmation).toBeDefined();
    }
  });

  it('describes the timer it will start', () => {
    const timer = toolNamed(createActionTools(makeDeps()), 'set_timer');
    expect(timer.confirmation!({ minutes: '1.5', label: 'Tea' })).toEqual({
      title: 'Start a timer?',
      detail: '1 min 30 s · Tea',
      confirmLabel: 'Start timer',
    });
  });

  it('starts the timer in seconds with its label once confirmed', async () => {
    const deps = makeDeps();
    const timer = toolNamed(createActionTools(deps), 'set_timer');
    await expect(
      timer.execute({ minutes: '10', label: 'Pasta' })
    ).resolves.toBe(
      'Done: a 10 min timer "Pasta" is running in the Clock app.'
    );
    expect(deps.clock.setTimer).toHaveBeenCalledWith(600, 'Pasta');
  });

  it('reports a Clock app that refused', async () => {
    const deps = makeDeps({
      clock: {
        setTimer: async () => false,
        setAlarm: async () => false,
        dismissAlarm: async () => false,
      },
    });
    const reminder = toolNamed(createActionTools(deps), 'set_reminder');
    await expect(
      reminder.execute({ time: '18:30', text: 'Call mom' })
    ).resolves.toBe('Failed: the Clock app did not accept the alarm.');
  });

  it('sets the alarm at the hour and minute asked and names the day it rings', async () => {
    const deps = makeDeps();
    const reminder = toolNamed(createActionTools(deps), 'set_reminder');
    expect(
      reminder.confirmation!({ time: '7 pm', text: 'Leki' })
    ).toMatchObject({
      detail: '19:00, Monday, 7 December 2026 · Leki',
    });
    await expect(
      reminder.execute({ time: '7 pm', text: 'Leki' })
    ).resolves.toBe(
      'Done: an alarm "Leki" will ring at 19:00 on Monday, 7 December 2026 in the Clock app.'
    );
    expect(deps.clock.setAlarm).toHaveBeenCalledWith(19, 0, 'Leki');
  });

  it('shows a time already past today as tomorrow, where the alarm really rings', () => {
    const reminder = toolNamed(createActionTools(makeDeps()), 'set_reminder');
    expect(
      reminder.confirmation!({ time: '09:00', text: 'Czynsz' })
    ).toMatchObject({ detail: '09:00, Tuesday, 8 December 2026 · Czynsz' });
  });

  it('asks only for the time, so moving an alarm needs no new note', async () => {
    const deps = makeDeps();
    const reminder = toolNamed(createActionTools(deps), 'set_reminder');
    expect(reminder.schema.parameters.required).toEqual(['time']);
    await reminder.execute({ time: '16:30' });
    expect(deps.clock.setAlarm).toHaveBeenCalledWith(16, 30, 'Alarm');
  });

  it.each([{}, { text: 'Alarm' }, { text: 'budzik' }, { text: 'Reminder' }])(
    'calls it an alarm on the card when the note %j names no task',
    async (note) => {
      const deps = makeDeps();
      const reminder = toolNamed(createActionTools(deps), 'set_reminder');
      const args = { time: '19:00', ...note };
      expect(reminder.confirmation!(args)).toEqual({
        title: 'Set an alarm?',
        detail: '19:00, Monday, 7 December 2026',
        confirmLabel: 'Set alarm',
      });
      expect(reminder.labelFor!(args)).toBe('Alarm');
      expect(reminder.preview!(args)).toBe('19:00');
      await expect(reminder.execute(args)).resolves.toBe(
        'Done: an alarm will ring at 19:00 on Monday, 7 December 2026 in the Clock app.'
      );
    }
  );

  it('keeps calling it a reminder when the note says what to remember', () => {
    const reminder = toolNamed(createActionTools(makeDeps()), 'set_reminder');
    const args = { time: '19:00', text: 'Leki' };
    expect(reminder.confirmation!(args)).toEqual({
      title: 'Set a reminder?',
      detail: '19:00, Monday, 7 December 2026 · Leki',
      confirmLabel: 'Set reminder',
    });
    expect(reminder.labelFor!(args)).toBe('Reminder');
    expect(reminder.preview!(args)).toBeUndefined();
  });

  it('accepts a dated time within 24 hours', async () => {
    const deps = makeDeps();
    const reminder = toolNamed(createActionTools(deps), 'set_reminder');
    await reminder.execute({ time: '2026-12-08 08:00', text: 'Bank' });
    expect(deps.clock.setAlarm).toHaveBeenCalledWith(8, 0, 'Bank');
  });

  it('refuses a later day instead of ringing tomorrow, and says when to ask again', async () => {
    const deps = makeDeps();
    const reminder = toolNamed(createActionTools(deps), 'set_reminder');
    const refusal = {
      error: expect.stringMatching(
        /no alarm was set\. An alarm can be set at most 24 hours ahead.*ask again within 24 hours of that time or have it saved as a calendar event/
      ),
    };
    expect(
      reminder.confirmation!({ time: 'friday 09:00', text: 'Czynsz' })
    ).toEqual(refusal);
    expect(
      reminder.confirmation!({ time: '2026-12-14 08:00', text: 'Bank' })
    ).toEqual(refusal);
    await expect(
      reminder.execute({ time: 'friday 09:00', text: 'Czynsz' })
    ).resolves.toMatch(/^Error: .*Friday, 11 December 2026/);
    expect(deps.clock.setAlarm).not.toHaveBeenCalled();
  });

  it('refuses a dated time that has already passed', () => {
    const reminder = toolNamed(createActionTools(makeDeps()), 'set_reminder');
    expect(
      reminder.confirmation!({ time: '2026-12-07 08:00', text: 'x' })
    ).toEqual({ error: expect.stringContaining('has already passed') });
  });

  it('turns a bad argument into an error before asking the user', () => {
    const tools = createActionTools(makeDeps());
    expect(
      toolNamed(tools, 'set_reminder').confirmation!({ time: 'soon' })
    ).toEqual({
      error: 'Error: "soon" is not a time like 18:30.',
    });
    expect(
      toolNamed(tools, 'open_link').confirmation!({ url: 'javascript:x' })
    ).toEqual({
      error: 'Error: "javascript:x" is not a web address.',
    });
    expect(toolNamed(tools, 'copy_to_clipboard').confirmation!({})).toEqual({
      error: expect.stringMatching(
        /^Error: copy_to_clipboard needs "text"\. Ask the user for it in one short question/
      ),
    });
  });

  it('copies the text and says on the card how much of a long one is hidden', async () => {
    const deps = makeDeps();
    const copy = toolNamed(createActionTools(deps), 'copy_to_clipboard');
    const long = 'a'.repeat(300);
    expect(
      (copy.confirmation!({ text: long }) as { detail: string }).detail
    ).toBe(`${'a'.repeat(119)}… (+181 more characters)`);
    await copy.execute({ text: 'ZIMA2026' });
    expect(deps.copyText).toHaveBeenCalledWith('ZIMA2026');
  });

  it('puts the host of a long link above it, so the card never hides where it goes', () => {
    const tools = createActionTools(makeDeps());
    const url = `https://example.com/track?d=${'x'.repeat(300)}`;
    const { detail } = toolNamed(tools, 'open_link').confirmation!({
      url,
    }) as { detail: string };
    const [host, preview] = detail.split('\n');
    expect(host).toBe('example.com');
    expect(preview).toMatch(/… \(\+\d+ more characters\)$/);
  });

  it('opens the normalized link and the place on the map', async () => {
    const deps = makeDeps();
    const tools = createActionTools(deps);
    await toolNamed(tools, 'open_link').execute({ url: 'wikipedia.org' });
    expect(deps.openUrl).toHaveBeenCalledWith('https://wikipedia.org');
    await expect(
      toolNamed(tools, 'open_map').execute({ place: 'Wawel, Kraków' })
    ).resolves.toEqual({
      content: 'Done: showing "Wawel, Kraków" in the maps app.',
      handoff: 'map',
    });
    expect(deps.openMap).toHaveBeenCalledWith('Wawel, Kraków');
  });

  it('does not claim the map is shown while Android asks which app to use', async () => {
    const tools = createActionTools(
      makeDeps({ openMap: async () => 'choosing-app' })
    );
    const result = await toolNamed(tools, 'open_map').execute({
      place: 'Wawel',
    });
    expect(result).toEqual({
      content: expect.stringMatching(/^Not shown yet: .*which app/),
      handoff: 'map-choice',
    });
  });

  it('reports a place no maps app could open as failed', async () => {
    const tools = createActionTools(
      makeDeps({ openMap: async () => 'failed' })
    );
    await expect(
      toolNamed(tools, 'open_map').execute({ place: 'Wawel' })
    ).resolves.toBe('Failed: no maps app could open it.');
  });
});

describe('remove_alarm', () => {
  it('shows the time on the card and asks the Clock app to remove that alarm', async () => {
    const deps = makeDeps();
    const remove = toolNamed(createActionTools(deps), 'remove_alarm');
    expect(remove.confirmation!({ time: '16:00' })).toEqual({
      title: 'Remove the alarm?',
      detail: '16:00',
      confirmLabel: 'Remove alarm',
    });
    await expect(remove.execute({ time: '4 pm' })).resolves.toBe(
      'Done: the Clock app removed the 16:00 alarm.'
    );
    expect(deps.clock!.dismissAlarm).toHaveBeenCalledWith(16, 0);
  });

  it('removes the alarm set last when the user only says "it"', async () => {
    const deps = makeDeps({
      clock: {
        setTimer: async () => true,
        setAlarm: async () => true,
        dismissAlarm: jest.fn(async () => true),
        lastAlarmSet: () => ({ hour: 16, minute: 0 }),
      },
    });
    const remove = toolNamed(createActionTools(deps), 'remove_alarm');
    expect(remove.saysWhatUserNeverSaid!({}, 'usun go')).toBeUndefined();
    expect(remove.confirmation!({})).toEqual(
      expect.objectContaining({ detail: '16:00' })
    );
    await remove.execute({});
    expect(deps.clock!.dismissAlarm).toHaveBeenCalledWith(16, 0);
  });

  it('asks for the time when no alarm was set here', () => {
    const remove = toolNamed(createActionTools(makeDeps()), 'remove_alarm');
    expect(remove.confirmation!({})).toEqual({
      error: expect.stringMatching(/^Error: remove_alarm needs "time"/),
    });
  });

  it('removes nothing at a time the user never named', () => {
    const remove = toolNamed(createActionTools(makeDeps()), 'remove_alarm');
    expect(remove.saysWhatUserNeverSaid!({ time: '7:00' }, 'usuń go')).toBe(
      NO_TIME_GIVEN
    );
    expect(
      remove.saysWhatUserNeverSaid!(
        { time: '16:00' },
        'ustaw alarm na 16\nusuń go'
      )
    ).toBeUndefined();
  });

  it('reports a time it cannot read and a Clock app that refused', async () => {
    const deps = makeDeps({
      clock: {
        setTimer: async () => true,
        setAlarm: async () => true,
        dismissAlarm: async () => false,
      },
    });
    const remove = toolNamed(createActionTools(deps), 'remove_alarm');
    expect(remove.confirmation!({ time: 'soon' })).toEqual({
      error: 'Error: "soon" is not a time like 16:00.',
    });
    await expect(remove.execute({ time: '16:00' })).resolves.toBe(
      'Failed: the Clock app did not take the request to remove the alarm.'
    );
  });
});

describe('the clock tools on a platform without a clock to drive', () => {
  it('are not offered at all, so the model never calls a timer that cannot start', () => {
    const names = createActionTools({
      copyText: async () => undefined,
      openUrl: async () => true,
      openMap: async () => 'launched',
      clockExists: false,
    }).map((tool) => tool.schema.name);
    expect(names).not.toContain('set_timer');
    expect(names).not.toContain('set_reminder');
    expect(names).not.toContain('remove_alarm');
    expect(names).toContain('copy_to_clipboard');
  });
});

describe('the clock tools on an iPhone, where Private Mind sets the alarm itself', () => {
  const OLDER_IOS = 'Alarms need iOS 26 or newer, so nothing was set.';

  it('says the alarm rings in Private Mind, not in the Clock app', async () => {
    const deps = makeDeps({ clockName: 'Private Mind' });
    const reminder = toolNamed(createActionTools(deps), 'set_reminder');
    await expect(
      reminder.execute({ time: '19:00', text: 'Leki' })
    ).resolves.toBe(
      'Done: an alarm "Leki" will ring at 19:00 on Monday, 7 December 2026 in Private Mind.'
    );
  });

  it('names Private Mind for a timer and a removed alarm too', async () => {
    const tools = createActionTools(makeDeps({ clockName: 'Private Mind' }));
    await expect(
      toolNamed(tools, 'set_timer').execute({ minutes: '5' })
    ).resolves.toMatch(/running in Private Mind\.$/);
    await expect(
      toolNamed(tools, 'remove_alarm').execute({ time: '16:00' })
    ).resolves.toBe('Done: Private Mind removed the 16:00 alarm.');
  });

  it('offers setting alarms on an older iOS and answers with why nothing was set', async () => {
    const tools = createActionTools(
      makeDeps({ clock: undefined, noClockReason: OLDER_IOS })
    );
    expect(
      toolNamed(tools, 'set_timer').confirmation!({ minutes: '5' })
    ).toEqual({ error: OLDER_IOS });
    await expect(
      toolNamed(tools, 'set_reminder').execute({ time: '18:30' })
    ).resolves.toBe(OLDER_IOS);
  });

  it('does not offer removing an alarm it could never have set, so a refusal cannot read as done', () => {
    const names = createActionTools(
      makeDeps({ clock: undefined, noClockReason: OLDER_IOS })
    ).map((tool) => tool.schema.name);
    expect(names).toContain('set_reminder');
    expect(names).not.toContain('remove_alarm');
  });

  it('says there is no such alarm when the removal finds none', async () => {
    const deps = makeDeps({
      clockName: 'Private Mind',
      removalFailsOnlyWithoutAnAlarm: true,
      clock: {
        setTimer: jest.fn(async () => true),
        setAlarm: jest.fn(async () => true),
        dismissAlarm: jest.fn(async () => false),
      },
    });
    await expect(
      toolNamed(createActionTools(deps), 'remove_alarm').execute({
        time: '22:30',
      })
    ).resolves.toBe(
      'Failed: there is no 22:30 alarm in Private Mind, so nothing was removed.'
    );
  });
});
