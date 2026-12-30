import type { SQLiteDatabase } from 'expo-sqlite';
import {
  MESSAGE_QUEUE_LIMIT,
  useMessageQueueStore,
  waitingFor,
} from '../store/messageQueueStore';

const CHAT = 7;
const OTHER_CHAT = 8;

const fakeDb = (rows: unknown[] = []) => {
  let nextId = 100;
  return {
    getAllAsync: jest.fn().mockResolvedValue(rows),
    runAsync: jest
      .fn()
      .mockImplementation(async () => ({ lastInsertRowId: nextId++ })),
  } as unknown as SQLiteDatabase & {
    runAsync: jest.Mock;
    getAllAsync: jest.Mock;
  };
};

const store = () => useMessageQueueStore.getState();
const texts = (chatId: number) =>
  waitingFor(store(), chatId).map((message) => message.text);
const draft = (text: string) => ({ text, attachments: [] });

describe('message queue', () => {
  beforeEach(async () => {
    useMessageQueueStore.setState({ db: null, queues: {}, handingOver: {} });
    await store().setDB(fakeDb());
  });

  it('keeps messages in the order they were queued, per chat', async () => {
    await store().enqueue(CHAT, draft('first'));
    await store().enqueue(OTHER_CHAT, draft('elsewhere'));
    await store().enqueue(CHAT, draft('second'));

    expect(texts(CHAT)).toEqual(['first', 'second']);
    expect(texts(OTHER_CHAT)).toEqual(['elsewhere']);
  });

  it('refuses a message once the queue is full', async () => {
    for (let i = 0; i < MESSAGE_QUEUE_LIMIT; i++) {
      expect(await store().enqueue(CHAT, draft(`m${i}`))).toBe(true);
    }
    expect(await store().enqueue(CHAT, draft('one too many'))).toBe(false);
    expect(texts(CHAT)).toHaveLength(MESSAGE_QUEUE_LIMIT);
  });

  it('hands over the oldest message and drops it once the turn took it', async () => {
    await store().enqueue(CHAT, draft('first'));
    await store().enqueue(CHAT, draft('second'));

    expect(store().handOverNext(CHAT)?.text).toBe('first');
    expect(texts(CHAT)).toEqual(['second']);

    store().settleHandOver(CHAT, true);
    expect(texts(CHAT)).toEqual(['second']);
    expect(store().queues[CHAT].map((message) => message.text)).toEqual([
      'second',
    ]);
  });

  it('returns a refused message to the front of the queue', async () => {
    await store().enqueue(CHAT, draft('first'));
    await store().enqueue(CHAT, draft('second'));

    store().handOverNext(CHAT);
    store().settleHandOver(CHAT, false);

    expect(texts(CHAT)).toEqual(['first', 'second']);
  });

  it('never hands over a second message while one is still leaving', async () => {
    await store().enqueue(CHAT, draft('first'));
    await store().enqueue(CHAT, draft('second'));

    expect(store().handOverNext(CHAT)?.text).toBe('first');
    expect(store().handOverNext(CHAT)).toBeNull();
  });

  it('removes one message without touching the rest', async () => {
    await store().enqueue(CHAT, draft('first'));
    await store().enqueue(CHAT, draft('second'));
    const [first] = waitingFor(store(), CHAT);

    store().remove(CHAT, first.id);

    expect(texts(CHAT)).toEqual(['second']);
  });

  it('forgets the queue of a deleted chat only', async () => {
    await store().enqueue(CHAT, draft('first'));
    await store().enqueue(OTHER_CHAT, draft('elsewhere'));

    store().clearChat(CHAT);

    expect(texts(CHAT)).toEqual([]);
    expect(texts(OTHER_CHAT)).toEqual(['elsewhere']);
  });

  it('brings back what was queued before the app was closed', async () => {
    await store().setDB(
      fakeDb([
        { id: 1, chatId: CHAT, content: 'first', attachments: null },
        {
          id: 2,
          chatId: CHAT,
          content: 'with photo',
          attachments: JSON.stringify([
            { id: 'a', type: 'image', uri: 'file:///a.png', status: 'ready' },
          ]),
        },
        { id: 3, chatId: CHAT, content: 'damaged', attachments: '{not json' },
      ])
    );

    expect(texts(CHAT)).toEqual(['first', 'with photo', 'damaged']);
    expect(waitingFor(store(), CHAT)[1].attachments).toHaveLength(1);
    expect(waitingFor(store(), CHAT)[2].attachments).toEqual([]);
  });
});
