import { ACCESS_DENIED } from './calendarTools';
import { closestByName, contactQueryOf } from './personName';
import type { ToolAccess } from '../../database/chatRepository';
import {
  needsAccess,
  type ChatTool,
  type ToolConfirmation,
  type ToolOutput,
} from './chatTools';
import {
  clippedText,
  missingArgument,
  previewText,
  stringArgument,
} from './toolArguments';
import { untrustedToolLine } from './untrustedToolText';

export interface ContactCard {
  name: string;
  phones: { number: string; label?: string }[];
  emails: { address: string; label?: string }[];
}

export type Channel = 'phone' | 'email';

export interface ContactToolDeps {
  findContacts: (name: string) => Promise<ContactCard[] | typeof ACCESS_DENIED>;
  findContactByAddress: (
    address: string,
    channel: Channel
  ) => Promise<ContactCard | null | typeof ACCESS_DENIED>;
  composeMessage: (number: string, text: string) => Promise<boolean>;
  composeEmail: (
    address: string,
    subject: string,
    body: string
  ) => Promise<boolean>;
  dial: (number: string) => Promise<boolean>;
  addContact: (contact: NewContact) => Promise<NewContactOutcome>;
}

export interface NewContact {
  name: string;
  phone?: string;
  email?: string;
}

export type NewContactOutcome = 'saved' | 'closed' | 'failed';

interface Recipient {
  name: string;
  address: string;
  outsideContacts?: boolean;
}

const MAX_LISTED_CONTACTS = 5;
const MIN_PHONE_DIGITS = 5;
const MESSAGE_MAX_CHARS = 1000;
const PREVIEW_MAX_CHARS = 160;
const MOBILE_LABEL = /mobile|cell|komór/i;

const PHONE_NUMBER = /^\+?[\d\s().-]+$/;
const EMAIL_ADDRESS =
  /^[^\s@?&,;:/<>"'%#]+@[^\s@?&,;:/<>"'%#]+\.[^\s@?&,;:/<>"'%#]+$/;

const NOT_IN_CONTACTS = 'Not in your contacts';

const NO_CONTACTS_ACCESS =
  'Error: Private Mind may not read the contacts. The user can allow it with the Open Settings button under this answer, or give the number.';

const isPhoneNumber = (text: string) =>
  PHONE_NUMBER.test(text) && text.replace(/\D/g, '').length >= MIN_PHONE_DIGITS;

const preferredPhone = (card: ContactCard) =>
  (
    card.phones.find((phone) => MOBILE_LABEL.test(phone.label ?? '')) ??
    card.phones[0]
  )?.number;

const addressOn = (card: ContactCard, channel: Channel) =>
  channel === 'phone' ? preferredPhone(card) : card.emails[0]?.address;

const CHANNEL_NOUN: Record<Channel, string> = {
  phone: 'a phone number',
  email: 'an email address',
};

const recipientAt = async (
  address: string,
  channel: Channel,
  deps: ContactToolDeps
): Promise<Recipient> => {
  const owner = await deps.findContactByAddress(address, channel);
  if (owner === ACCESS_DENIED) return { name: address, address };
  return owner
    ? { name: owner.name, address }
    : { name: address, address, outsideContacts: true };
};

type RecipientError = { error: string; access?: ToolAccess };

const asToolOutput = ({ error, access }: RecipientError): ToolOutput => ({
  content: error,
  access,
});

const resolveRecipient = async (
  to: string,
  channel: Channel,
  deps: ContactToolDeps
): Promise<Recipient | RecipientError> => {
  if (channel === 'phone' && isPhoneNumber(to)) {
    return recipientAt(to, channel, deps);
  }
  if (channel === 'email' && EMAIL_ADDRESS.test(to)) {
    return recipientAt(to, channel, deps);
  }
  const found = await deps.findContacts(contactQueryOf(to));
  if (found === ACCESS_DENIED) {
    return { error: NO_CONTACTS_ACCESS, access: 'contacts' };
  }
  const reachable = closestByName(
    contactQueryOf(to),
    found.filter((card) => addressOn(card, channel)),
    (card) => card.name
  );
  if (reachable.length === 0) {
    return {
      error: `Error: no contact named "${to}" has ${CHANNEL_NOUN[channel]}. Ask the user for it.`,
    };
  }
  const names = [...new Set(reachable.map((card) => card.name))];
  if (names.length > 1) {
    return {
      error: `Error: several contacts match "${to}": ${names
        .slice(0, MAX_LISTED_CONTACTS)
        .join(', ')}. Ask the user which one.`,
    };
  }
  return {
    name: reachable[0].name,
    address: addressOn(reachable[0], channel)!,
  };
};

const describeRecipient = ({ name, address }: Recipient) =>
  name === address ? address : `${name} (${address})`;

const withContactsNote = (line: string, recipient: Recipient) =>
  recipient.outsideContacts ? `${line}\n${NOT_IN_CONTACTS}` : line;

const contactLine = (card: ContactCard): string => {
  const phones = card.phones.map((phone) =>
    phone.label ? `${phone.label} ${phone.number}` : phone.number
  );
  const emails = card.emails.map((email) => email.address);
  const details = [...phones, ...emails].join('; ') || 'no number or email';
  return `- ${card.name}: ${details}`;
};

const findContactTool = (deps: ContactToolDeps): ChatTool => ({
  label: 'Looked up contacts',
  kind: 'info',
  readsPrivateData: true,
  preview: (args) => stringArgument(args, 'name') ?? undefined,
  schema: {
    name: 'find_contact',
    description: "Find a person's numbers and emails in the contacts.",
    parameters: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
    },
  },
  execute: async (args) => {
    const name = stringArgument(args, 'name');
    if (!name) return missingArgument('find_contact', 'name');
    const found = await deps.findContacts(contactQueryOf(name));
    if (found === ACCESS_DENIED) {
      return needsAccess('contacts', NO_CONTACTS_ACCESS);
    }
    if (found.length === 0) return `No contact matches "${name}".`;
    return found.slice(0, MAX_LISTED_CONTACTS).map(contactLine).join('\n');
  },
});

const recipientConfirmation = async (
  args: Record<string, unknown>,
  tool: string,
  channel: Channel,
  deps: ContactToolDeps
): Promise<Recipient | RecipientError> => {
  const to = stringArgument(args, 'to');
  if (!to) return { error: missingArgument(tool, 'to') };
  return resolveRecipient(to, channel, deps);
};

const sendMessageTool = (deps: ContactToolDeps): ChatTool => ({
  label: 'Text message',
  kind: 'action',
  preview: (args) => stringArgument(args, 'to') ?? undefined,
  schema: {
    name: 'send_message',
    description: 'Write a text message for the user to send.',
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'name or number' },
        text: { type: 'string' },
      },
      required: ['to', 'text'],
    },
  },
  confirmation: async (args): Promise<ToolConfirmation> => {
    const text = stringArgument(args, 'text');
    if (!text) return { error: missingArgument('send_message', 'text') };
    const recipient = await recipientConfirmation(
      args,
      'send_message',
      'phone',
      deps
    );
    if ('error' in recipient) return recipient;
    return {
      title: `Text ${recipient.name}?`,
      detail: `${withContactsNote(describeRecipient(recipient), recipient)}\n${previewText(text, PREVIEW_MAX_CHARS)}`,
      confirmLabel: 'Open Messages',
    };
  },
  execute: async (args) => {
    const text = stringArgument(args, 'text');
    if (!text) return missingArgument('send_message', 'text');
    const recipient = await recipientConfirmation(
      args,
      'send_message',
      'phone',
      deps
    );
    if ('error' in recipient) return asToolOutput(recipient);
    const opened = await deps.composeMessage(
      recipient.address,
      clippedText(text, MESSAGE_MAX_CHARS)
    );
    return opened
      ? {
          content: `Not sent yet: Messages opened a draft to ${describeRecipient(recipient)}. Only the user can send it, by tapping Send there; do not say it was sent.`,
          handoff: 'message',
        }
      : 'Failed: no messaging app could open.';
  },
});

const sendEmailTool = (deps: ContactToolDeps): ChatTool => ({
  label: 'Email',
  kind: 'action',
  preview: (args) => stringArgument(args, 'to') ?? undefined,
  schema: {
    name: 'send_email',
    description: 'Write an email for the user to send.',
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'name or email' },
        subject: { type: 'string' },
        body: { type: 'string' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  confirmation: async (args): Promise<ToolConfirmation> => {
    const recipient = await recipientConfirmation(
      args,
      'send_email',
      'email',
      deps
    );
    if ('error' in recipient) return recipient;
    const subject = stringArgument(args, 'subject') ?? '';
    const body = stringArgument(args, 'body') ?? '';
    return {
      title: `Email ${recipient.name}?`,
      detail: [
        withContactsNote(describeRecipient(recipient), recipient),
        subject,
        previewText(body, PREVIEW_MAX_CHARS),
      ]
        .filter(Boolean)
        .join('\n'),
      confirmLabel: 'Open Mail',
    };
  },
  execute: async (args) => {
    const recipient = await recipientConfirmation(
      args,
      'send_email',
      'email',
      deps
    );
    if ('error' in recipient) return asToolOutput(recipient);
    const opened = await deps.composeEmail(
      recipient.address,
      stringArgument(args, 'subject') ?? '',
      clippedText(stringArgument(args, 'body') ?? '', MESSAGE_MAX_CHARS)
    );
    return opened
      ? {
          content: `Not sent yet: the mail app opened a draft to ${describeRecipient(recipient)}. Only the user can send it, by tapping Send there; do not say it was sent.`,
          handoff: 'email',
        }
      : 'Failed: no mail app could open.';
  },
});

const callTool = (deps: ContactToolDeps): ChatTool => ({
  label: 'Call',
  kind: 'action',
  preview: (args) => stringArgument(args, 'to') ?? undefined,
  schema: {
    name: 'call_phone',
    description: 'Call someone; the user starts the call.',
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'name or number' },
      },
      required: ['to'],
    },
  },
  confirmation: async (args): Promise<ToolConfirmation> => {
    const recipient = await recipientConfirmation(
      args,
      'call_phone',
      'phone',
      deps
    );
    if ('error' in recipient) return recipient;
    return {
      title: `Call ${recipient.name}?`,
      detail: withContactsNote(recipient.address, recipient),
      confirmLabel: 'Open Phone',
    };
  },
  execute: async (args) => {
    const recipient = await recipientConfirmation(
      args,
      'call_phone',
      'phone',
      deps
    );
    if ('error' in recipient) return asToolOutput(recipient);
    return (await deps.dial(recipient.address))
      ? {
          content: `Not called yet: the phone app opened with ${describeRecipient(recipient)}. Only the user can start the call there; do not say the call was made.`,
          handoff: 'call',
        }
      : 'Failed: no phone app could open.';
  },
});

const newContactOf = (
  args: Record<string, unknown>
): NewContact | { error: string } => {
  const name = stringArgument(args, 'name')?.trim();
  const phone = stringArgument(args, 'phone')?.trim() || undefined;
  const email = stringArgument(args, 'email')?.trim() || undefined;
  if (!name) return { error: 'Error: add_contact needs a name.' };
  if (!phone && !email) {
    return {
      error: `Error: add_contact needs a phone number or an email address for ${name}. Ask the user for it.`,
    };
  }
  if (phone && !isPhoneNumber(phone)) {
    return { error: `Error: "${phone}" is not a phone number.` };
  }
  if (email && !EMAIL_ADDRESS.test(email)) {
    return { error: `Error: "${email}" is not an email address.` };
  }
  return { name, phone, email };
};

const NEW_CONTACT_RESULTS: Record<NewContactOutcome, (name: string) => string> =
  {
    saved: (name) => `Saved: ${name} is now in the contacts.`,
    closed: (name) =>
      `Not saved: the user closed the new contact form, so ${name} is not in the contacts.`,
    failed: () => 'Failed: the contacts app could not open.',
  };

const addContactTool = (deps: ContactToolDeps): ChatTool => ({
  label: 'Add contact',
  kind: 'action',
  preview: (args) => stringArgument(args, 'name') ?? undefined,
  schema: {
    name: 'add_contact',
    description: 'Save a new contact; the user confirms in Contacts.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        phone: { type: 'string' },
        email: { type: 'string' },
      },
      required: ['name'],
    },
  },
  confirmation: async (args): Promise<ToolConfirmation> => {
    const contact = newContactOf(args);
    if ('error' in contact) return contact;
    return {
      title: `Add ${contact.name} to contacts?`,
      detail: [contact.phone, contact.email].filter(Boolean).join('\n'),
      confirmLabel: 'Open Contacts',
    };
  },
  execute: async (args) => {
    const contact = newContactOf(args);
    if ('error' in contact) return contact.error;
    const outcome = await deps.addContact(contact);
    const content = NEW_CONTACT_RESULTS[outcome](contact.name);
    if (outcome === 'failed') return content;
    return {
      content,
      handoff: outcome === 'saved' ? 'contact-saved' : 'contact-not-saved',
    };
  },
});

const withCleanText = (card: ContactCard): ContactCard => ({
  name: untrustedToolLine(card.name),
  phones: card.phones.map((phone) => ({
    number: untrustedToolLine(phone.number),
    label: phone.label && untrustedToolLine(phone.label),
  })),
  emails: card.emails.map((email) => ({
    address: untrustedToolLine(email.address),
    label: email.label && untrustedToolLine(email.label),
  })),
});

const readingCleanCards = (deps: ContactToolDeps): ContactToolDeps => ({
  ...deps,
  findContacts: async (name) => {
    const found = await deps.findContacts(name);
    return found === ACCESS_DENIED ? found : found.map(withCleanText);
  },
  findContactByAddress: async (address, channel) => {
    const owner = await deps.findContactByAddress(address, channel);
    return owner && owner !== ACCESS_DENIED ? withCleanText(owner) : owner;
  },
});

export const createContactTools = (deps: ContactToolDeps): ChatTool[] => {
  const cleanDeps = readingCleanCards(deps);
  return [
    findContactTool(cleanDeps),
    sendMessageTool(cleanDeps),
    sendEmailTool(cleanDeps),
    callTool(cleanDeps),
    addContactTool(cleanDeps),
  ];
};
