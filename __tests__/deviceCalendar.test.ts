import {
  getDefaultCalendarSync,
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
