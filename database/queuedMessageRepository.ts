import { type SQLiteDatabase } from 'expo-sqlite';
import type { Attachment } from '../hooks/useAttachment';

export interface QueuedMessage {
  id: number;
  chatId: number;
  text: string;
  attachments: Attachment[];
}

export type QueuedMessageDraft = Pick<QueuedMessage, 'text' | 'attachments'>;

interface QueuedMessageRow {
  id: number;
  chatId: number;
  content: string;
  attachments: string | null;
}

const parseAttachments = (stored: string | null): Attachment[] => {
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const createQueuedMessagesTable = (db: SQLiteDatabase) =>
  db.execAsync(`
    CREATE TABLE IF NOT EXISTS queuedMessages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chatId INTEGER NOT NULL,
      content TEXT NOT NULL,
      attachments TEXT DEFAULT NULL,
      FOREIGN KEY (chatId) REFERENCES chats (id) ON DELETE CASCADE
    );
  `);

export const getQueuedMessages = async (
  db: SQLiteDatabase
): Promise<QueuedMessage[]> => {
  const rows = await db.getAllAsync<QueuedMessageRow>(
    `SELECT id, chatId, content, attachments FROM queuedMessages ORDER BY id`
  );
  return rows.map((row) => ({
    id: row.id,
    chatId: row.chatId,
    text: row.content,
    attachments: parseAttachments(row.attachments),
  }));
};

export const insertQueuedMessage = async (
  db: SQLiteDatabase,
  chatId: number,
  draft: QueuedMessageDraft
): Promise<number> => {
  const result = await db.runAsync(
    `INSERT INTO queuedMessages (chatId, content, attachments) VALUES (?, ?, ?)`,
    [
      chatId,
      draft.text,
      draft.attachments.length ? JSON.stringify(draft.attachments) : null,
    ]
  );
  return result.lastInsertRowId;
};

export const deleteQueuedMessage = (db: SQLiteDatabase, id: number) =>
  db.runAsync(`DELETE FROM queuedMessages WHERE id = ?`, [id]);

export const deleteQueuedMessagesOfChat = (
  db: SQLiteDatabase,
  chatId: number
) => db.runAsync(`DELETE FROM queuedMessages WHERE chatId = ?`, [chatId]);
