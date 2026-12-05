import {
  createActionTools,
  normalizeLink,
  parseClockTime,
  parseTimerMinutes,
  type ActionToolDeps,
} from '../utils/tools/actionTools';
import type { ChatTool } from '../utils/tools/chatTools';

const makeDeps = (overrides: Partial<ActionToolDeps> = {}) => {
  const deps = {
    copyText: jest.fn(async () => {}),
    openUrl: jest.fn(async () => true),
    openMap: jest.fn(async () => true),
    clock: {
      setTimer: jest.fn(async () => true),
      setAlarm: jest.fn(async () => true),
    },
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
      clock: { setTimer: async () => false, setAlarm: async () => false },
    });
    const reminder = toolNamed(createActionTools(deps), 'set_reminder');
    await expect(
      reminder.execute({ time: '18:30', text: 'Call mom' })
    ).resolves.toBe('Failed: the Clock app did not accept the alarm.');
  });

  it('sets the alarm at the hour and minute asked', async () => {
    const deps = makeDeps();
    const reminder = toolNamed(createActionTools(deps), 'set_reminder');
    expect(
      reminder.confirmation!({ time: '7 pm', text: 'Leki' })
    ).toMatchObject({
      detail: '19:00 · Leki',
    });
    await reminder.execute({ time: '7 pm', text: 'Leki' });
    expect(deps.clock.setAlarm).toHaveBeenCalledWith(19, 0, 'Leki');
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
      error: 'Error: copy_to_clipboard needs a "text" argument.',
    });
  });

  it('copies the text and previews a long one in the card', async () => {
    const deps = makeDeps();
    const copy = toolNamed(createActionTools(deps), 'copy_to_clipboard');
    const long = 'a'.repeat(300);
    expect(
      (copy.confirmation!({ text: long }) as { detail: string }).detail
    ).toHaveLength(120);
    await copy.execute({ text: 'ZIMA2026' });
    expect(deps.copyText).toHaveBeenCalledWith('ZIMA2026');
  });

  it('opens the normalized link and the place on the map', async () => {
    const deps = makeDeps();
    const tools = createActionTools(deps);
    await toolNamed(tools, 'open_link').execute({ url: 'wikipedia.org' });
    expect(deps.openUrl).toHaveBeenCalledWith('https://wikipedia.org');
    await expect(
      toolNamed(tools, 'open_map').execute({ place: 'Wawel, Kraków' })
    ).resolves.toBe('Done: showing "Wawel, Kraków" in the maps app.');
    expect(deps.openMap).toHaveBeenCalledWith('Wawel, Kraków');
  });
});
