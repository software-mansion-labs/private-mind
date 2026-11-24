import { create } from 'zustand';
import type { ReverbLanguage } from 'react-native-executorch';

interface ReadAloudVoicesLanguageStore {
  language: ReverbLanguage;
  setLanguage: (language: ReverbLanguage) => void;
}

export const useReadAloudVoicesLanguageStore =
  create<ReadAloudVoicesLanguageStore>((set) => ({
    language: 'en',
    setLanguage: (language) => set({ language }),
  }));
