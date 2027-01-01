import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { Settings } from 'react-native-pulsar';
import { MAX_CUSTOM_SYSTEM_PROMPT_LENGTH } from '../constants/settings';
import type { ReverbLanguage } from 'react-native-executorch';
import {
  classifySpeed,
  isUsableFactor,
  recordedSpeedClass,
  smoothedFactor,
  type SpeedClassRecord,
} from '../utils/read-aloud/readAloudDelivery';
import {
  DEFAULT_READ_ALOUD_QUALITY,
  DEFAULT_READ_ALOUD_SPEED,
  isReadAloudQualityChoice,
  isReadAloudSpeed,
  nearestReadAloudSpeed,
  type ReadAloudQualityChoice,
} from '../constants/read-aloud';
import {
  type ConversationMemory,
  DEFAULT_CONVERSATION_MEMORY,
  sanitizeConversationMemory,
} from '../constants/context-window';

const RETIRED_READ_ALOUD_KEYS = [
  'readAloudEngine',
  'readAloudFailedEngines',
  'readAloudEngineTrialNoticeShown',
];

const withoutRetiredKeys = (persisted: unknown): Partial<SettingsStore> =>
  Object.fromEntries(
    Object.entries((persisted ?? {}) as Record<string, unknown>).filter(
      ([key]) => !RETIRED_READ_ALOUD_KEYS.includes(key)
    )
  ) as Partial<SettingsStore>;

export type ThemePreference = 'system' | 'light' | 'dark';

export interface SettingsStore {
  customSystemPrompt: string;
  setCustomSystemPrompt: (prompt: string) => void;
  showPerformanceMetrics: boolean;
  setShowPerformanceMetrics: (show: boolean) => void;
  sendsHardQuestionsToBiggerModel: boolean;
  setSendsHardQuestionsToBiggerModel: (enabled: boolean) => void;
  sendsDocumentsToOwnComputer: boolean;
  setSendsDocumentsToOwnComputer: (enabled: boolean) => void;
  chosenBiggerModelId: number | null;
  setChosenBiggerModelId: (modelId: number | null) => void;
  dismissedWhatsNewVersion: string | null;
  dismissWhatsNew: (version: string) => void;
  themePreference: ThemePreference;
  setThemePreference: (preference: ThemePreference) => void;
  readAloudSpeed: number;
  setReadAloudSpeed: (speed: number) => void;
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
  readAloudUseAnyway: boolean;
  setReadAloudUseAnyway: (enabled: boolean) => void;
  hapticsEnabled: boolean;
  setHapticsEnabled: (enabled: boolean) => void;
  conversationMemory: ConversationMemory;
  setConversationMemory: (memory: ConversationMemory) => void;
  toolCallingEnabled: boolean;
  setToolCallingEnabled: (enabled: boolean) => void;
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
      sendsHardQuestionsToBiggerModel: false,
      setSendsHardQuestionsToBiggerModel: (sendsHardQuestionsToBiggerModel) =>
        set({ sendsHardQuestionsToBiggerModel }),
      sendsDocumentsToOwnComputer: true,
      setSendsDocumentsToOwnComputer: (sendsDocumentsToOwnComputer) =>
        set({ sendsDocumentsToOwnComputer }),
      chosenBiggerModelId: null,
      setChosenBiggerModelId: (chosenBiggerModelId) =>
        set({ chosenBiggerModelId }),
      dismissedWhatsNewVersion: null,
      dismissWhatsNew: (dismissedWhatsNewVersion) =>
        set({ dismissedWhatsNewVersion }),
      themePreference: 'system',
      setThemePreference: (themePreference) => set({ themePreference }),
      readAloudSpeed: DEFAULT_READ_ALOUD_SPEED,
      setReadAloudSpeed: (readAloudSpeed) => {
        if (isReadAloudSpeed(readAloudSpeed)) set({ readAloudSpeed });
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
      forgetReadAloudSpeed: (configKey) =>
        set((state) => ({
          readAloudSlowNoticeShown: false,
          readAloudTooSlowNoticeShown: false,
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
        })),
      readAloudSlowNoticeShown: false,
      markReadAloudSlowNoticeShown: () =>
        set({ readAloudSlowNoticeShown: true }),
      readAloudTooSlowNoticeShown: false,
      markReadAloudTooSlowNoticeShown: () =>
        set({ readAloudTooSlowNoticeShown: true }),
      readAloudUseAnyway: false,
      setReadAloudUseAnyway: (readAloudUseAnyway) =>
        set({ readAloudUseAnyway }),
      hapticsEnabled: true,
      setHapticsEnabled: (hapticsEnabled) => {
        Settings.enableHaptics(hapticsEnabled);
        set({ hapticsEnabled });
      },
      conversationMemory: DEFAULT_CONVERSATION_MEMORY,
      setConversationMemory: (conversationMemory) =>
        set({ conversationMemory }),
      toolCallingEnabled: false,
      setToolCallingEnabled: (toolCallingEnabled) =>
        set({ toolCallingEnabled }),
      hasHydrated: false,
    }),
    {
      name: 'app-settings',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        customSystemPrompt: state.customSystemPrompt,
        showPerformanceMetrics: state.showPerformanceMetrics,
        sendsHardQuestionsToBiggerModel: state.sendsHardQuestionsToBiggerModel,
        sendsDocumentsToOwnComputer: state.sendsDocumentsToOwnComputer,
        chosenBiggerModelId: state.chosenBiggerModelId,
        dismissedWhatsNewVersion: state.dismissedWhatsNewVersion,
        themePreference: state.themePreference,
        readAloudSpeed: state.readAloudSpeed,
        readAloudQuality: state.readAloudQuality,
        readAloudVoices: state.readAloudVoices,
        readAloudAuto: state.readAloudAuto,
        readAloudSpeedByConfig: state.readAloudSpeedByConfig,
        readAloudSpeedClassByConfig: state.readAloudSpeedClassByConfig,
        readAloudSlowNoticeShown: state.readAloudSlowNoticeShown,
        readAloudTooSlowNoticeShown: state.readAloudTooSlowNoticeShown,
        readAloudUseAnyway: state.readAloudUseAnyway,
        hapticsEnabled: state.hapticsEnabled,
        conversationMemory: state.conversationMemory,
        toolCallingEnabled: state.toolCallingEnabled,
      }),
      merge: (persisted, current) => {
        const stored = withoutRetiredKeys(persisted);
        return {
          ...current,
          ...stored,
          readAloudSpeed: nearestReadAloudSpeed(
            stored.readAloudSpeed ?? current.readAloudSpeed
          ),
          readAloudQuality: isReadAloudQualityChoice(stored.readAloudQuality)
            ? stored.readAloudQuality
            : DEFAULT_READ_ALOUD_QUALITY,
          conversationMemory: sanitizeConversationMemory(
            stored.conversationMemory
          ),
        };
      },
      onRehydrateStorage: () => (state) => {
        Settings.enableHaptics(state?.hapticsEnabled ?? true);
        useSettingsStore.setState({ hasHydrated: true });
      },
    }
  )
);
