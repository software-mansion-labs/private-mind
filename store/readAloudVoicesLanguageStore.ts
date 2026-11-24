import { create } from 'zustand';
import type { ReverbLanguage } from 'react-native-executorch';
import { deviceLanguage } from '../utils/deviceLanguage';
import { isReadAloudLanguage } from '../utils/readAloudPlan';

const FALLBACK_LANGUAGE: ReverbLanguage = 'en';

export const deviceReadAloudLanguage = (): ReverbLanguage => {
  const code = deviceLanguage()?.code;
  return code && isReadAloudLanguage(code) ? code : FALLBACK_LANGUAGE;
};

interface ReadAloudVoicesLanguageStore {
  language: ReverbLanguage;
  setLanguage: (language: ReverbLanguage) => void;
}

export const useReadAloudVoicesLanguageStore =
  create<ReadAloudVoicesLanguageStore>((set) => ({
    language: deviceReadAloudLanguage(),
    setLanguage: (language) => set({ language }),
  }));
