import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { MAX_CUSTOM_SYSTEM_PROMPT_LENGTH } from '../constants/settings';
import type { ReverbLanguage } from 'react-native-executorch';
import {
  classifySpeed,
  isUsableFactor,
  recordedSpeedClass,
  smoothedFactor,
  type SpeedClassRecord,
} from '../utils/readAloudDelivery';
import { resetAlternativeEngineBlock } from '../utils/readAloudAlternativeBlock';
import {
  DEFAULT_READ_ALOUD_QUALITY,
  DEFAULT_READ_ALOUD_SPEED,
  isReadAloudQualityChoice,
  DEFAULT_READ_ALOUD_ENGINE,
  isReadAloudEngine,
  type ReadAloudEngine,
  isReadAloudSpeed,
  nearestReadAloudSpeed,
  type ReadAloudQualityChoice,
  type ReadAloudBackend,
} from '../constants/read-aloud';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface SettingsStore {
  customSystemPrompt: string;
  setCustomSystemPrompt: (prompt: string) => void;
  showPerformanceMetrics: boolean;
  setShowPerformanceMetrics: (show: boolean) => void;
  dismissedWhatsNewVersion: string | null;
  dismissWhatsNew: (version: string) => void;
  themePreference: ThemePreference;
  setThemePreference: (preference: ThemePreference) => void;
  readAloudSpeed: number;
  setReadAloudSpeed: (speed: number) => void;
  readAloudEngine: ReadAloudEngine;
  setReadAloudEngine: (engine: ReadAloudEngine) => void;
  readAloudQuality: ReadAloudQualityChoice;
  setReadAloudQuality: (quality: ReadAloudQualityChoice) => void;
  readAloudAuto: boolean;
  setReadAloudAuto: (enabled: boolean) => void;
  readAloudVoices: Partial<Record<ReverbLanguage, string>>;
  setReadAloudVoice: (language: ReverbLanguage, voice: string) => void;
  forgetReadAloudVoice: (voice: string) => void;
  readAloudSpeedByConfig: Record<string, number>;
  readAloudSpeedClassByConfig: Record<string, SpeedClassRecord>;
  recordReadAloudSpeed: (configKey: string, realTimeFactor: number) => void;
  forgetReadAloudSpeed: (configKey: string) => void;
  readAloudSlowNoticeShown: boolean;
  markReadAloudSlowNoticeShown: () => void;
  readAloudTooSlowNoticeShown: boolean;
  markReadAloudTooSlowNoticeShown: () => void;
  readAloudFailedEngines: ReadAloudBackend[];
  markReadAloudEngineFailed: (engine: ReadAloudBackend) => void;
  clearReadAloudFailedEngines: () => void;
  readAloudEngineTrialNoticeShown: boolean;
  markReadAloudEngineTrialNoticeShown: () => void;
  readAloudUseAnyway: boolean;
  setReadAloudUseAnyway: (enabled: boolean) => void;
  hasHydrated: boolean;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      customSystemPrompt: '',
      setCustomSystemPrompt: (customSystemPrompt) =>
        set({
          customSystemPrompt: customSystemPrompt
            .trim()
            .slice(0, MAX_CUSTOM_SYSTEM_PROMPT_LENGTH),
        }),
      showPerformanceMetrics: false,
      setShowPerformanceMetrics: (showPerformanceMetrics) =>
        set({ showPerformanceMetrics }),
      dismissedWhatsNewVersion: null,
      dismissWhatsNew: (dismissedWhatsNewVersion) =>
        set({ dismissedWhatsNewVersion }),
      themePreference: 'system',
      setThemePreference: (themePreference) => set({ themePreference }),
      readAloudSpeed: DEFAULT_READ_ALOUD_SPEED,
      setReadAloudSpeed: (readAloudSpeed) => {
        if (isReadAloudSpeed(readAloudSpeed)) set({ readAloudSpeed });
      },
      readAloudEngine: DEFAULT_READ_ALOUD_ENGINE,
      setReadAloudEngine: (readAloudEngine) => {
        if (isReadAloudEngine(readAloudEngine)) set({ readAloudEngine });
      },
      readAloudQuality: DEFAULT_READ_ALOUD_QUALITY,
      setReadAloudQuality: (readAloudQuality) => {
        if (isReadAloudQualityChoice(readAloudQuality))
          set({ readAloudQuality });
      },
      readAloudAuto: false,
      setReadAloudAuto: (readAloudAuto) => set({ readAloudAuto }),
      readAloudVoices: {},
      setReadAloudVoice: (language, voice) =>
        set((state) => ({
          readAloudVoices: { ...state.readAloudVoices, [language]: voice },
        })),
      forgetReadAloudVoice: (voice) =>
        set((state) => ({
          readAloudVoices: Object.fromEntries(
            Object.entries(state.readAloudVoices).filter(
              ([, chosen]) => chosen !== voice
            )
          ),
        })),
      readAloudSpeedByConfig: {},
      readAloudSpeedClassByConfig: {},
      recordReadAloudSpeed: (configKey, realTimeFactor) =>
        set((state) => {
          if (!isUsableFactor(realTimeFactor)) return state;
          const factor = smoothedFactor(
            state.readAloudSpeedByConfig[configKey],
            realTimeFactor
          );
          const speedClass = classifySpeed(
            factor,
            recordedSpeedClass(
              state.readAloudSpeedByConfig,
              state.readAloudSpeedClassByConfig,
              configKey
            )
          );
          return {
            readAloudSpeedByConfig: {
              ...state.readAloudSpeedByConfig,
              [configKey]: factor,
            },
            readAloudSpeedClassByConfig: {
              ...state.readAloudSpeedClassByConfig,
              [configKey]: { factor, speedClass },
            },
          };
        }),
      forgetReadAloudSpeed: (configKey) => {
        resetAlternativeEngineBlock();
        set((state) => ({
          readAloudSlowNoticeShown: false,
          readAloudTooSlowNoticeShown: false,
          readAloudEngineTrialNoticeShown: false,
          readAloudSpeedByConfig: Object.fromEntries(
            Object.entries(state.readAloudSpeedByConfig).filter(
              ([key]) => key !== configKey
            )
          ),
          readAloudSpeedClassByConfig: Object.fromEntries(
            Object.entries(state.readAloudSpeedClassByConfig).filter(
              ([key]) => key !== configKey
            )
          ),
        }));
      },
      readAloudSlowNoticeShown: false,
      markReadAloudSlowNoticeShown: () =>
        set({ readAloudSlowNoticeShown: true }),
      readAloudTooSlowNoticeShown: false,
      markReadAloudTooSlowNoticeShown: () =>
        set({ readAloudTooSlowNoticeShown: true }),
      readAloudFailedEngines: [],
      markReadAloudEngineFailed: (engine) =>
        set((state) => ({
          readAloudFailedEngines: state.readAloudFailedEngines.includes(engine)
            ? state.readAloudFailedEngines
            : [...state.readAloudFailedEngines, engine],
        })),
      clearReadAloudFailedEngines: () => set({ readAloudFailedEngines: [] }),
      readAloudEngineTrialNoticeShown: false,
      markReadAloudEngineTrialNoticeShown: () =>
        set({ readAloudEngineTrialNoticeShown: true }),
      readAloudUseAnyway: false,
      setReadAloudUseAnyway: (readAloudUseAnyway) =>
        set({ readAloudUseAnyway }),
      hasHydrated: false,
    }),
    {
      name: 'app-settings',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        customSystemPrompt: state.customSystemPrompt,
        showPerformanceMetrics: state.showPerformanceMetrics,
        dismissedWhatsNewVersion: state.dismissedWhatsNewVersion,
        themePreference: state.themePreference,
        readAloudSpeed: state.readAloudSpeed,
        readAloudQuality: state.readAloudQuality,
        readAloudEngine: state.readAloudEngine,
        readAloudVoices: state.readAloudVoices,
        readAloudAuto: state.readAloudAuto,
        readAloudSpeedByConfig: state.readAloudSpeedByConfig,
        readAloudSpeedClassByConfig: state.readAloudSpeedClassByConfig,
        readAloudSlowNoticeShown: state.readAloudSlowNoticeShown,
        readAloudTooSlowNoticeShown: state.readAloudTooSlowNoticeShown,
        readAloudFailedEngines: state.readAloudFailedEngines,
        readAloudEngineTrialNoticeShown: state.readAloudEngineTrialNoticeShown,
        readAloudUseAnyway: state.readAloudUseAnyway,
      }),
      merge: (persisted, current) => {
        const stored = (persisted ?? {}) as Partial<SettingsStore>;
        return {
          ...current,
          ...stored,
          readAloudSpeed: nearestReadAloudSpeed(
            stored.readAloudSpeed ?? current.readAloudSpeed
          ),
        };
      },
      onRehydrateStorage: () => () => {
        useSettingsStore.setState({ hasHydrated: true });
      },
    }
  )
);
