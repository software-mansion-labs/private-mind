import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ReverbLanguage } from 'react-native-executorch';
import { deviceLanguage } from '../utils/deviceLanguage';
import { isReadAloudLanguage } from '../utils/read-aloud/readAloudPlan';

const FALLBACK_LANGUAGE: ReverbLanguage = 'en';

export const deviceReadAloudLanguage = (): ReverbLanguage => {
  const code = deviceLanguage()?.code;
  return code && isReadAloudLanguage(code) ? code : FALLBACK_LANGUAGE;
};

interface ReadAloudVoicesLanguageStore {
  language: ReverbLanguage;
  setLanguage: (language: ReverbLanguage) => void;
  hasHydrated: boolean;
}

export const useReadAloudVoicesLanguageStore =
  create<ReadAloudVoicesLanguageStore>()(
    persist(
      (set) => ({
        language: deviceReadAloudLanguage(),
        setLanguage: (language) => set({ language }),
        hasHydrated: false,
      }),
      {
        name: 'read-aloud-voices-language',
        version: 1,
        storage: createJSONStorage(() => AsyncStorage),
        partialize: (state) => ({ language: state.language }),
        merge: (persisted, current) => {
          const saved = (persisted ??
            {}) as Partial<ReadAloudVoicesLanguageStore>;
          return saved.language && isReadAloudLanguage(saved.language)
            ? { ...current, language: saved.language }
            : current;
        },
        onRehydrateStorage: () => () => {
          useReadAloudVoicesLanguageStore.setState({ hasHydrated: true });
        },
      }
    )
  );
