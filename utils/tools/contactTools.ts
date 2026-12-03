import { ACCESS_DENIED } from './calendarTools';
import type { ChatTool, ToolConfirmation } from './chatTools';
import { clippedText, missingArgument, stringArgument } from './toolArguments';

export interface ContactCard {
  name: string;
  phones: { number: string; label?: string }[];
  emails: { address: string; label?: string }[];
}

export interface ContactToolDeps {
  findContacts: (name: string) => Promise<ContactCard[] | typeof ACCESS_DENIED>;
  composeMessage: (number: string, text: string) => Promise<boolean>;
  composeEmail: (
    address: string,
    subject: string,
    body: string
  ) => Promise<boolean>;
  dial: (number: string) => Promise<boolean>;
}

type Channel = 'phone' | 'email';

interface Recipient {
  name: string;
  address: string;
}

const MAX_LISTED_CONTACTS = 5;
const MIN_PHONE_DIGITS = 5;
const MESSAGE_MAX_CHARS = 1000;
const PREVIEW_MAX_CHARS = 160;
const MOBILE_LABEL = /mobile|cell|komór/i;

const PHONE_NUMBER = /^\+?[\d\s().-]+$/;
const EMAIL_ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const NO_CONTACTS_ACCESS =
  'Error: Private Mind may not read the contacts. The user can allow it in the phone settings, or give the number.';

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

const resolveRecipient = async (
  to: string,
  channel: Channel,
  deps: ContactToolDeps
): Promise<Recipient | { error: string }> => {
  if (channel === 'phone' && isPhoneNumber(to))
    return { name: to, address: to };
  if (channel === 'email' && EMAIL_ADDRESS.test(to)) {
    return { name: to, address: to };
  }
  const found = await deps.findContacts(to);
  if (found === ACCESS_DENIED) return { error: NO_CONTACTS_ACCESS };
  const reachable = found.filter((card) => addressOn(card, channel));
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
  preview: (args) => stringArgument(args, 'name') ?? undefined,
  schema: {
    name: 'find_contact',
    description:
      "Look up a person in the user's contacts and get their phone numbers and emails.",
    parameters: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
    },
  },
  execute: async (args) => {
    const name = stringArgument(args, 'name');
    if (!name) return missingArgument('find_contact', 'name');
    const found = await deps.findContacts(name);
    if (found === ACCESS_DENIED) return NO_CONTACTS_ACCESS;
    if (found.length === 0) return `No contact matches "${name}".`;
    return found.slice(0, MAX_LISTED_CONTACTS).map(contactLine).join('\n');
  },
});

const recipientConfirmation = async (
  args: Record<string, unknown>,
  tool: string,
  channel: Channel,
  deps: ContactToolDeps
): Promise<Recipient | { error: string }> => {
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
    description:
      'Write a text message (SMS). The Messages app opens with it and the user taps Send.',
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'contact name or phone number' },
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
      detail: `${describeRecipient(recipient)}\n${clippedText(text, PREVIEW_MAX_CHARS)}`,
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
    if ('error' in recipient) return recipient.error;
    const opened = await deps.composeMessage(
      recipient.address,
      clippedText(text, MESSAGE_MAX_CHARS)
    );
    return opened
      ? `Not sent yet: Messages opened a draft to ${describeRecipient(recipient)}. Only the user can send it, by tapping Send there; do not say it was sent.`
      : 'Failed: no messaging app could open.';
  },
});

const sendEmailTool = (deps: ContactToolDeps): ChatTool => ({
  label: 'Email',
  kind: 'action',
  preview: (args) => stringArgument(args, 'to') ?? undefined,
  schema: {
    name: 'send_email',
    description:
      'Write an email. The mail app opens with it and the user taps Send.',
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'contact name or email address' },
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
    return {
      title: `Email ${recipient.name}?`,
      detail: [describeRecipient(recipient), subject]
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
    if ('error' in recipient) return recipient.error;
    const opened = await deps.composeEmail(
      recipient.address,
      stringArgument(args, 'subject') ?? '',
      clippedText(stringArgument(args, 'body') ?? '', MESSAGE_MAX_CHARS)
    );
    return opened
      ? `Not sent yet: the mail app opened a draft to ${describeRecipient(recipient)}. Only the user can send it, by tapping Send there; do not say it was sent.`
      : 'Failed: no mail app could open.';
  },
});

const callTool = (deps: ContactToolDeps): ChatTool => ({
  label: 'Call',
  kind: 'action',
  preview: (args) => stringArgument(args, 'to') ?? undefined,
  schema: {
    name: 'call_phone',
    description:
      'Call someone. The phone app opens with the number and the user starts the call.',
    parameters: {
      type: 'object',
      properties: {
        to: { type: 'string', description: 'contact name or phone number' },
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
      detail: recipient.address,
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
    if ('error' in recipient) return recipient.error;
    return (await deps.dial(recipient.address))
      ? `Not called yet: the phone app opened with ${describeRecipient(recipient)}. Only the user can start the call there; do not say the call was made.`
      : 'Failed: no phone app could open.';
  },
});

export const createContactTools = (deps: ContactToolDeps): ChatTool[] => [
  findContactTool(deps),
  sendMessageTool(deps),
  sendEmailTool(deps),
  callTool(deps),
];
