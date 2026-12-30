import { type SQLiteDatabase } from 'expo-sqlite';
import { create } from 'zustand';
import {
  deleteQueuedMessage,
  deleteQueuedMessagesOfChat,
  getQueuedMessages,
  insertQueuedMessage,
  type QueuedMessage,
  type QueuedMessageDraft,
} from '../database/queuedMessageRepository';

export const MESSAGE_QUEUE_LIMIT = 5;

const NOTHING_QUEUED: readonly QueuedMessage[] = [];

interface MessageQueueStore {
  db: SQLiteDatabase | null;
  queues: Record<number, QueuedMessage[]>;
  setDB: (db: SQLiteDatabase) => Promise<void>;
  enqueue: (chatId: number, draft: QueuedMessageDraft) => Promise<boolean>;
  remove: (chatId: number, id: number) => void;
  handingOver: Record<number, number>;
  handOverNext: (chatId: number) => QueuedMessage | null;
  settleHandOver: (chatId: number, accepted: boolean) => void;
  clearChat: (chatId: number) => void;
}

const byChat = (messages: QueuedMessage[]) =>
  messages.reduce<Record<number, QueuedMessage[]>>((queues, message) => {
    (queues[message.chatId] ??= []).push(message);
    return queues;
  }, {});

const logFailedWrite = (error: unknown) =>
  console.error('Failed to save the message queue', error);

export const queuedFor = (
  queues: Record<number, QueuedMessage[]>,
  chatId: number | null
): readonly QueuedMessage[] =>
  (chatId !== null && queues[chatId]) || NOTHING_QUEUED;

export const waitingFor = (
  state: Pick<MessageQueueStore, 'queues' | 'handingOver'>,
  chatId: number | null
): readonly QueuedMessage[] => {
  const queued = queuedFor(state.queues, chatId);
  const leaving = chatId === null ? undefined : state.handingOver[chatId];
  if (leaving === undefined) return queued;
  const waiting = queued.filter((message) => message.id !== leaving);
  return waiting.length ? waiting : NOTHING_QUEUED;
};

export const useMessageQueueStore = create<MessageQueueStore>((set, get) => ({
  db: null,
  queues: {},
  handingOver: {},

  setDB: async (db) => {
    set({ db });
    try {
      set({ queues: byChat(await getQueuedMessages(db)) });
    } catch (error) {
      console.error('Failed to load the message queue', error);
    }
  },

  enqueue: async (chatId, draft) => {
    const { db, queues } = get();
    if (!db || queuedFor(queues, chatId).length >= MESSAGE_QUEUE_LIMIT) {
      return false;
    }
    const id = await insertQueuedMessage(db, chatId, draft);
    set((state) => ({
      queues: {
        ...state.queues,
        [chatId]: [
          ...queuedFor(state.queues, chatId),
          { id, chatId, ...draft },
        ],
      },
    }));
    return true;
  },

  remove: (chatId, id) => {
    const { db } = get();
    set((state) => ({
      queues: {
        ...state.queues,
        [chatId]: queuedFor(state.queues, chatId).filter(
          (message) => message.id !== id
        ),
      },
    }));
    if (db) deleteQueuedMessage(db, id).catch(logFailedWrite);
  },

  handOverNext: (chatId) => {
    const { queues, handingOver } = get();
    if (handingOver[chatId] !== undefined) return null;
    const next = queuedFor(queues, chatId)[0];
    if (!next) return null;
    set({ handingOver: { ...handingOver, [chatId]: next.id } });
    return next;
  },

  settleHandOver: (chatId, accepted) => {
    const id = get().handingOver[chatId];
    if (id === undefined) return;
    set((state) => {
      const { [chatId]: _settled, ...rest } = state.handingOver;
      return { handingOver: rest };
    });
    if (accepted) get().remove(chatId, id);
  },

  clearChat: (chatId) => {
    const { db } = get();
    set((state) => {
      const { [chatId]: _cleared, ...queues } = state.queues;
      const { [chatId]: _leaving, ...handingOver } = state.handingOver;
      return { queues, handingOver };
    });
    if (db) deleteQueuedMessagesOfChat(db, chatId).catch(logFailedWrite);
  },
}));
