import {
  canReadMessageNotifications,
  openMessageAccessSettings,
  readMessageNotifications,
} from '../../modules/message-notifications';
import { ACCESS_DENIED } from './calendarTools';
import type { MessageToolDeps, ReceivedMessage } from './messageTools';

const readMessages = async (): Promise<
  ReceivedMessage[] | typeof ACCESS_DENIED
> => {
  const messages = await readMessageNotifications();
  if (messages === null) return ACCESS_DENIED;
  return messages.map((message) => ({
    app: message.app,
    sender: message.sender,
    conversation: message.conversation ?? undefined,
    text: message.text,
    time: new Date(message.time),
  }));
};

export const deviceMessages = (): MessageToolDeps | undefined =>
  canReadMessageNotifications()
    ? { readMessages, askForAccess: openMessageAccessSettings }
    : undefined;
