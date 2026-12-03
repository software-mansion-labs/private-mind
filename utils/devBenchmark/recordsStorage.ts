import AsyncStorage from '@react-native-async-storage/async-storage';
import { emptyRecordBook, parseRecordBook, type RecordBook } from './records';

const RECORDS_STORE_KEY = 'dev_benchmark_records';

export const loadRecordBook = async (): Promise<RecordBook> => {
  try {
    const text = await AsyncStorage.getItem(RECORDS_STORE_KEY);
    return (text && parseRecordBook(text)) || emptyRecordBook();
  } catch {
    return emptyRecordBook();
  }
};

export const saveRecordBook = (book: RecordBook): Promise<void> =>
  AsyncStorage.setItem(RECORDS_STORE_KEY, JSON.stringify(book));

export const clearRecordBook = (): Promise<void> =>
  AsyncStorage.removeItem(RECORDS_STORE_KEY);
