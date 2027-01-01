import {
  ExpoCalendarEvent,
  getCalendarPermissions,
  getCalendars,
  getDefaultCalendarSync,
  listEvents,
  requestCalendarPermissions,
} from 'expo-calendar';
import { Platform } from 'react-native';
import { deviceCalendar } from '../utils/tools/devicePersonal';

const ENTRY = {
  title: 'Dentist',
  start: new Date(2026, 11, 7, 14, 0),
  end: new Date(2026, 11, 7, 15, 0),
};

const calendarWhoseFormReports = (action: string) => ({
  addEventWithForm: jest.fn(async () => ({ action, id: null })),
});

describe('deviceCalendar().addEvent on iOS', () => {
  beforeEach(() => {
    Platform.OS = 'ios';
    (requestCalendarPermissions as jest.Mock).mockResolvedValue({
      granted: true,
    });
    (getCalendarPermissions as jest.Mock).mockResolvedValue({
      granted: true,
    });
  });

  it.each([
    ['saved', 'saved'],
    ['canceled', 'closed'],
    ['deleted', 'closed'],
    ['done', 'unknown'],
  ])('reads the form action %s as %s', async (action, outcome) => {
    (getDefaultCalendarSync as jest.Mock).mockReturnValueOnce(
      calendarWhoseFormReports(action)
    );
    await expect(deviceCalendar().addEvent(ENTRY)).resolves.toBe(outcome);
  });

  it('tells the tool when calendar access is refused', async () => {
    (getDefaultCalendarSync as jest.Mock).mockClear();
    (requestCalendarPermissions as jest.Mock).mockResolvedValueOnce({
      granted: false,
    });
    await expect(deviceCalendar().addEvent(ENTRY)).resolves.toBe('denied');
    expect(getDefaultCalendarSync).not.toHaveBeenCalled();
  });

  it('fails when the form cannot open', async () => {
    (getDefaultCalendarSync as jest.Mock).mockReturnValueOnce({
      addEventWithForm: jest.fn(async () => {
        throw new Error('no view controller');
      }),
    });
    await expect(deviceCalendar().addEvent(ENTRY)).resolves.toBe('failed');
  });
});

describe('calendar access after a refusal', () => {
  const day = new Date(2026, 11, 8);

  const freshCalendar = (grantedInSettings: boolean) => {
    let isolated:
      | {
          calendar: ReturnType<typeof deviceCalendar>;
          request: jest.Mock;
          check: jest.Mock;
        }
      | undefined;
    jest.isolateModules(() => {
      const expoCalendar = require('expo-calendar');
      const request = expoCalendar.requestCalendarPermissions as jest.Mock;
      const check = expoCalendar.getCalendarPermissions as jest.Mock;
      request.mockResolvedValue({ granted: false });
      check.mockResolvedValue({ granted: grantedInSettings });
      const { deviceCalendar: isolatedCalendar } =
        require('../utils/tools/devicePersonal') as typeof import('../utils/tools/devicePersonal');
      isolated = { calendar: isolatedCalendar(), request, check };
    });
    return isolated!;
  };

  beforeEach(() => {
    Platform.OS = 'android';
  });

  it('does not show the system prompt again once the user refused it, so a retried call cannot ask twice', async () => {
    const { calendar, request, check } = freshCalendar(false);
    await expect(calendar.readEvents(day, day)).resolves.toBe('denied');
    await expect(calendar.readEvents(day, day)).resolves.toBe('denied');
    expect(request).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('reads the calendar once access is allowed in Settings after a refusal', async () => {
    const { calendar, request } = freshCalendar(true);
    await expect(calendar.readEvents(day, day)).resolves.toBe('denied');
    await expect(calendar.readEvents(day, day)).resolves.toEqual([]);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('deviceCalendar() reading and changing events', () => {
  const day = new Date(2026, 11, 8);
  const change = {
    title: 'Dentist',
    renamed: true,
    start: new Date(2026, 11, 8, 18, 0),
    end: new Date(2026, 11, 8, 19, 0),
  };

  beforeEach(() => {
    (requestCalendarPermissions as jest.Mock).mockResolvedValue({
      granted: true,
    });
    (getCalendarPermissions as jest.Mock).mockResolvedValue({
      granted: true,
    });
  });

  it('marks events the tools may not change', async () => {
    (getCalendars as jest.Mock).mockResolvedValueOnce([
      { id: 'mine', allowsModifications: true },
      { id: 'holidays', allowsModifications: false },
    ]);
    (listEvents as jest.Mock).mockResolvedValueOnce([
      {
        id: 'e1',
        calendarId: 'mine',
        title: 'Gym',
        startDate: '2026-12-08T18:00:00',
        endDate: '2026-12-08T19:00:00',
        recurrenceRule: { frequency: 'weekly' },
      },
      {
        id: 'e2',
        calendarId: 'holidays',
        title: 'Holiday',
        startDate: '2026-12-08T00:00:00',
        endDate: '2026-12-09T00:00:00',
        allDay: true,
        recurrenceRule: null,
      },
    ]);
    await expect(
      deviceCalendar().readEvents(day, new Date(2026, 11, 9))
    ).resolves.toEqual([
      expect.objectContaining({
        id: 'e1',
        repeats: true,
        readOnly: false,
      }),
      expect.objectContaining({
        id: 'e2',
        repeats: false,
        readOnly: true,
      }),
    ]);
  });

  it('writes the new title, start and end into the event', async () => {
    const update = jest.fn(async () => {});
    (ExpoCalendarEvent.get as jest.Mock).mockResolvedValueOnce({ update });
    await expect(deviceCalendar().updateEvent('e1', change)).resolves.toBe(
      'saved'
    );
    expect(ExpoCalendarEvent.get).toHaveBeenCalledWith('e1');
    expect(update).toHaveBeenCalledWith({
      title: 'Dentist',
      startDate: change.start,
      endDate: change.end,
    });
  });

  it('leaves the title alone when the event only moves', async () => {
    const update = jest.fn(async () => {});
    (ExpoCalendarEvent.get as jest.Mock).mockResolvedValueOnce({ update });
    await deviceCalendar().updateEvent('e1', { ...change, renamed: false });
    expect(update).toHaveBeenCalledWith({
      startDate: change.start,
      endDate: change.end,
    });
  });

  it('fails when the calendar refuses the change', async () => {
    (ExpoCalendarEvent.get as jest.Mock).mockResolvedValueOnce({
      update: jest.fn(async () => {
        throw new Error('read-only');
      }),
    });
    await expect(deviceCalendar().updateEvent('e1', change)).resolves.toBe(
      'failed'
    );
  });
});
