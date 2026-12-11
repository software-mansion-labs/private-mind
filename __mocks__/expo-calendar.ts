export const EntityTypes = { EVENT: 'event', REMINDER: 'reminder' } as const;

export const requestCalendarPermissions = jest.fn(() =>
  Promise.resolve({ granted: false })
);
export const getCalendarPermissions = jest.fn(() =>
  Promise.resolve({ granted: false })
);
export const getCalendars = jest.fn(() => Promise.resolve([]));
export const listEvents = jest.fn(() => Promise.resolve([]));
export const getDefaultCalendarSync = jest.fn(() => null);
export const ExpoCalendarEvent = { get: jest.fn() };
