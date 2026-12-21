import type { SQLiteDatabase } from 'expo-sqlite';
import {
  type FinishedAnswerUsage,
  recordAnswerUsage,
} from '../database/usageStatsRepository';

export const countFinishedAnswer = async (
  db: SQLiteDatabase,
  answer: FinishedAnswerUsage
): Promise<void> => {
  if (answer.tokens <= 0) return;
  try {
    await recordAnswerUsage(db, answer);
  } catch (error) {
    console.warn('Counting the answer failed:', error);
  }
};
