import type { SQLiteDatabase } from 'expo-sqlite';

const mockRecordAnswerUsage = jest.fn<Promise<void>, unknown[]>(async () => {});

jest.mock('../database/usageStatsRepository', () => ({
  recordAnswerUsage: (...args: unknown[]) => mockRecordAnswerUsage(...args),
}));

import { countFinishedAnswer } from '../utils/answerUsage';

const db = {} as SQLiteDatabase;
const finished = {
  chatId: 3,
  messageId: 41,
  modelName: 'Qwen 2.5 0.5B',
  tokens: 180,
  words: 120,
  tokensPerSecond: 33,
};

beforeEach(() => {
  mockRecordAnswerUsage.mockClear();
});

describe('counting a finished answer', () => {
  it('records the answer', async () => {
    await countFinishedAnswer(db, finished);

    expect(mockRecordAnswerUsage).toHaveBeenCalledWith(db, finished);
  });

  it('records nothing for an answer the model did not generate', async () => {
    await countFinishedAnswer(db, { ...finished, tokens: 0 });

    expect(mockRecordAnswerUsage).not.toHaveBeenCalled();
  });

  it('keeps the chat going when counting fails', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockRecordAnswerUsage.mockRejectedValueOnce(
      new Error('database is locked')
    );

    await expect(countFinishedAnswer(db, finished)).resolves.toBeUndefined();
  });
});
