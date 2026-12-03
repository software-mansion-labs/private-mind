import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';
import {
  bookFromRuns,
  emptyRecordBook,
  mergeRecordBooks,
  parseRecordBook,
  type RecordBook,
} from './records';
import { clearRecordBook, saveRecordBook } from './recordsStorage';

const adopt = async (book: RecordBook): Promise<void> => {
  await saveRecordBook(book);
  useDevBenchmarkStore.setState({ records: book, recordBreaks: null });
};

export const importRecords = async (text: string): Promise<boolean> => {
  const incoming = parseRecordBook(text);
  if (!incoming) return false;
  await adopt(
    mergeRecordBooks(useDevBenchmarkStore.getState().records, incoming)
  );
  return true;
};

export const rebuildRecordsFromHistory = async (): Promise<void> => {
  const { records, history } = useDevBenchmarkStore.getState();
  await adopt(mergeRecordBooks(records, bookFromRuns(history)));
};

export const resetRecords = async (): Promise<void> => {
  await clearRecordBook();
  useDevBenchmarkStore.setState({
    records: emptyRecordBook(),
    recordBreaks: null,
  });
};
