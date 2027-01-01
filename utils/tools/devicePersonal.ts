import * as Calendar from 'expo-calendar';
import {
  Contact,
  ContactField,
  getPermissionsAsync,
  requestPermissionsAsync,
} from 'expo-contacts';
import { Linking, Platform } from 'react-native';
import { foldForMatching } from '../queryTerms';
import {
  ACCESS_DENIED,
  type CalendarEntry,
  type CalendarToolDeps,
  type EventChange,
  type EventChangeOutcome,
  type EventFormOutcome,
  type NewCalendarEntry,
} from './calendarTools';
import type {
  Channel,
  ContactCard,
  ContactToolDeps,
  NewContact,
  NewContactOutcome,
} from './contactTools';
import { familyWordsFor, nameMatchesQuery } from './personName';

const CONTACT_FIELDS = [
  ContactField.FULL_NAME,
  ContactField.PHONES,
  ContactField.EMAILS,
] as const;
const NAME_MATCH_LIMIT = 20;
const FULL_SCAN_LIMIT = 2000;
const PHONE_TAIL_DIGITS = 9;

const openWithSystem = async (url: string): Promise<boolean> => {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
};

const refusedThisSession = { calendar: false, contacts: false };

const allowedAfterAsking = async (
  access: keyof typeof refusedThisSession,
  ask: () => Promise<{ granted: boolean }>,
  check: () => Promise<{ granted: boolean }>
): Promise<boolean> => {
  const { granted } = await (refusedThisSession[access] ? check() : ask());
  refusedThisSession[access] = !granted;
  return granted;
};

const calendarAllowed = () =>
  allowedAfterAsking(
    'calendar',
    Calendar.requestCalendarPermissions,
    Calendar.getCalendarPermissions
  );

const contactsAllowed = () =>
  allowedAfterAsking('contacts', requestPermissionsAsync, getPermissionsAsync);

const eventCalendars = () => Calendar.getCalendars(Calendar.EntityTypes.EVENT);

const readEvents = async (
  from: Date,
  to: Date
): Promise<CalendarEntry[] | typeof ACCESS_DENIED> => {
  if (!(await calendarAllowed())) return ACCESS_DENIED;
  const calendars = await eventCalendars();
  if (calendars.length === 0) return [];
  const readOnlyCalendars = new Set(
    calendars
      .filter((calendar) => !calendar.allowsModifications)
      .map((calendar) => calendar.id)
  );
  const events = await Calendar.listEvents(calendars, from, to);
  return events.map((event) => ({
    id: event.id,
    title: event.title || '(no title)',
    start: new Date(event.startDate),
    end: new Date(event.endDate),
    allDay: !!event.allDay,
    location: event.location || undefined,
    repeats: !!event.recurrenceRule,
    readOnly: readOnlyCalendars.has(event.calendarId),
  }));
};

const updateEvent = async (
  id: string,
  change: EventChange
): Promise<EventChangeOutcome> => {
  try {
    if (!(await calendarAllowed())) return ACCESS_DENIED;
    const event = await Calendar.ExpoCalendarEvent.get(id);
    await event.update({
      ...(change.renamed && { title: change.title }),
      startDate: change.start,
      endDate: change.end,
    });
    return 'saved';
  } catch {
    return 'failed';
  }
};

const writableCalendar = async () => {
  if (Platform.OS === 'ios') return Calendar.getDefaultCalendarSync();
  const calendars = (await eventCalendars()).filter(
    (calendar) => calendar.allowsModifications
  );
  return calendars.find((calendar) => calendar.isPrimary) ?? calendars[0];
};

const OUTCOME_OF_FORM_ACTION: Record<string, EventFormOutcome> = {
  saved: 'saved',
  canceled: 'closed',
  deleted: 'closed',
};

const addEvent = async (entry: NewCalendarEntry): Promise<EventFormOutcome> => {
  try {
    if (!(await calendarAllowed())) return ACCESS_DENIED;
    const calendar = await writableCalendar();
    if (!calendar) return 'failed';
    const { action } = await calendar.addEventWithForm({
      title: entry.title,
      startDate: entry.start,
      endDate: entry.end,
      location: entry.location,
    });
    return OUTCOME_OF_FORM_ACTION[action] ?? 'unknown';
  } catch {
    return 'failed';
  }
};

type ContactDetails = Awaited<
  ReturnType<typeof Contact.getAllDetails<typeof CONTACT_FIELDS>>
>[number];

const toCard = (details: ContactDetails): ContactCard => ({
  name: details.fullName?.trim() || '(no name)',
  phones: (details.phones ?? [])
    .filter((phone) => phone.number)
    .map((phone) => ({
      number: phone.number!,
      label: phone.label ?? undefined,
    })),
  emails: (details.emails ?? [])
    .filter((email) => email.address)
    .map((email) => ({
      address: email.address!,
      label: email.label ?? undefined,
    })),
});

const isNamed = (query: string) => {
  const matches = nameMatchesQuery(query);
  return (card: ContactCard) => matches(card.name);
};

const isNamedOneOf = (words: Set<string>) => (card: ContactCard) =>
  foldForMatching(card.name)
    .split(/\s+/)
    .some((word) => words.has(word));

const findContacts = async (
  name: string
): Promise<ContactCard[] | typeof ACCESS_DENIED> => {
  if (!(await contactsAllowed())) return ACCESS_DENIED;
  const direct = await Contact.getAllDetails(CONTACT_FIELDS, {
    name,
    limit: NAME_MATCH_LIMIT,
  });
  const directCards = direct.map(toCard);
  const atWordStart = directCards.filter(isNamed(name));
  if (atWordStart.length > 0) return atWordStart;
  if (directCards.length > 0) return directCards;
  const everyone = (
    await Contact.getAllDetails(CONTACT_FIELDS, { limit: FULL_SCAN_LIMIT })
  ).map(toCard);
  const byName = everyone.filter(isNamed(name));
  if (byName.length > 0) return byName;
  const family = familyWordsFor(name);
  return family ? everyone.filter(isNamedOneOf(family)) : [];
};

const phoneTail = (number: string) =>
  number.replace(/\D/g, '').slice(-PHONE_TAIL_DIGITS);

const holdsAddress = (address: string, channel: Channel) => {
  if (channel === 'email') {
    const wanted = address.trim().toLowerCase();
    return (card: ContactCard) =>
      card.emails.some(
        (email) => email.address.trim().toLowerCase() === wanted
      );
  }
  const wanted = phoneTail(address);
  return (card: ContactCard) =>
    card.phones.some((phone) => phoneTail(phone.number) === wanted);
};

const findContactByAddress = async (
  address: string,
  channel: Channel
): Promise<ContactCard | null | typeof ACCESS_DENIED> => {
  if (!(await getPermissionsAsync()).granted) return ACCESS_DENIED;
  const everyone = (
    await Contact.getAllDetails(CONTACT_FIELDS, { limit: FULL_SCAN_LIMIT })
  ).map(toCard);
  return everyone.find(holdsAddress(address, channel)) ?? null;
};

const smsUrl = (number: string, text: string) =>
  `sms:${number.replace(/[^\d+]/g, '')}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(text)}`;

const mailUrl = (address: string, subject: string, body: string) =>
  `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

const NAME_PARTS = /^(\S+)\s*(.*)$/;

const addContact = async ({
  name,
  phone,
  email,
}: NewContact): Promise<NewContactOutcome> => {
  const [, givenName = name, familyName = ''] = NAME_PARTS.exec(name) ?? [];
  try {
    const saved = await Contact.presentCreateForm({
      givenName,
      familyName: familyName || undefined,
      phones: phone ? [{ label: 'mobile', number: phone }] : undefined,
      emails: email ? [{ label: 'home', address: email }] : undefined,
    });
    return saved ? 'saved' : 'closed';
  } catch {
    return 'failed';
  }
};

export const deviceCalendar = (): Omit<CalendarToolDeps, 'now'> => ({
  readEvents,
  addEvent,
  updateEvent,
});

export const deviceContacts = (): ContactToolDeps => ({
  findContacts,
  findContactByAddress,
  composeMessage: (number, text) => openWithSystem(smsUrl(number, text)),
  composeEmail: (address, subject, body) =>
    openWithSystem(mailUrl(address, subject, body)),
  dial: (number) => openWithSystem(`tel:${number.replace(/[^\d+]/g, '')}`),
  addContact,
});
