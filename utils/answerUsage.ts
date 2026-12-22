import type { SQLiteDatabase } from 'expo-sqlite';
import {
  type FinishedAnswerUsage,
  loadUsageTotals,
  markMilestoneShown,
  recordAnswerUsage,
} from '../database/usageStatsRepository';
import { useMilestoneNudgeStore } from '../store/milestoneNudgeStore';
import { type MilestoneAsk } from './askAfterAnswer';
import { milestoneToOffer, summarizeUsage } from './usageStats';

const recordAnswer = async (
  db: SQLiteDatabase,
  answer: FinishedAnswerUsage
): Promise<boolean> => {
  if (answer.tokens <= 0) return false;
  try {
    await recordAnswerUsage(db, answer);
    return true;
  } catch (error) {
    console.warn('Counting the answer failed:', error);
    return false;
  }
};

const reachedMilestone = async (
  db: SQLiteDatabase,
  recorded: Promise<boolean>
): Promise<number | null> => {
  if (!(await recorded)) return null;
  try {
    const totals = await loadUsageTotals(db);
    return milestoneToOffer(
      summarizeUsage(totals).pages,
      totals.milestonePagesShown
    );
  } catch (error) {
    console.warn('Reading the page count failed:', error);
    return null;
  }
};

const showMilestone = async (db: SQLiteDatabase, pages: number) => {
  try {
    if (!(await markMilestoneShown(db, pages))) return;
    const { tokens } = summarizeUsage(await loadUsageTotals(db));
    useMilestoneNudgeStore.getState().showMilestone(pages, tokens);
  } catch (error) {
    console.warn('Showing the milestone failed:', error);
  }
};

export const countFinishedAnswer = (
  db: SQLiteDatabase,
  answer: FinishedAnswerUsage
): MilestoneAsk => {
  const recorded = recordAnswer(db, answer);
  return {
    reached: () => reachedMilestone(db, recorded),
    show: (pages) => showMilestone(db, pages),
  };
};
