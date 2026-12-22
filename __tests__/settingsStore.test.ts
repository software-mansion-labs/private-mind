import AsyncStorage from '@react-native-async-storage/async-storage';
import { Settings } from 'react-native-pulsar';
import { useSettingsStore } from '../store/settingsStore';
import { MAX_CUSTOM_SYSTEM_PROMPT_LENGTH } from '../constants/settings';

describe('useSettingsStore', () => {
  beforeEach(() => {
    useSettingsStore.setState({
      customSystemPrompt: '',
      showPerformanceMetrics: false,
      themePreference: 'system',
      readAloudSpeed: 1,
      readAloudQuality: 'balanced',
      readAloudVoices: {},
      readAloudAuto: false,
    });
  });

  it('keeps the automatic conversation memory until the user picks a level', () => {
    expect(useSettingsStore.getState().conversationMemory).toBe('auto');
    useSettingsStore.getState().setConversationMemory('high');
    expect(useSettingsStore.getState().conversationMemory).toBe('high');
    useSettingsStore.getState().setConversationMemory('auto');
  });

  it('follows the system theme until the user picks one', () => {
    expect(useSettingsStore.getState().themePreference).toBe('system');
    useSettingsStore.getState().setThemePreference('dark');
    expect(useSettingsStore.getState().themePreference).toBe('dark');
  });

  it('defaults to an empty custom system prompt', () => {
    expect(useSettingsStore.getState().customSystemPrompt).toBe('');
  });

  it('stores a custom system prompt', () => {
    useSettingsStore.getState().setCustomSystemPrompt('Be concise.');
    expect(useSettingsStore.getState().customSystemPrompt).toBe('Be concise.');
  });

  it('trims surrounding whitespace', () => {
    useSettingsStore.getState().setCustomSystemPrompt('  Be concise.  ');
    expect(useSettingsStore.getState().customSystemPrompt).toBe('Be concise.');
  });

  it('clamps a prompt longer than the limit', () => {
    const tooLong = 'a'.repeat(MAX_CUSTOM_SYSTEM_PROMPT_LENGTH + 50);
    useSettingsStore.getState().setCustomSystemPrompt(tooLong);
    expect(useSettingsStore.getState().customSystemPrompt).toHaveLength(
      MAX_CUSTOM_SYSTEM_PROMPT_LENGTH
    );
  });

  it('keeps a prompt at exactly the limit intact', () => {
    const exact = 'a'.repeat(MAX_CUSTOM_SYSTEM_PROMPT_LENGTH);
    useSettingsStore.getState().setCustomSystemPrompt(exact);
    expect(useSettingsStore.getState().customSystemPrompt).toBe(exact);
  });

  it('hides performance metrics by default', () => {
    expect(useSettingsStore.getInitialState().showPerformanceMetrics).toBe(
      false
    );
  });

  it('toggles performance metrics on and off', () => {
    useSettingsStore.getState().setShowPerformanceMetrics(true);
    expect(useSettingsStore.getState().showPerformanceMetrics).toBe(true);

    useSettingsStore.getState().setShowPerformanceMetrics(false);
    expect(useSettingsStore.getState().showPerformanceMetrics).toBe(false);
  });

  it('reads aloud at normal speed and automatic quality by default', () => {
    const initial = useSettingsStore.getInitialState();
    expect(initial.readAloudSpeed).toBe(1);
    expect(initial.readAloudQuality).toBe('auto');
  });

  it('keeps a chosen read-aloud speed and quality', () => {
    useSettingsStore.getState().setReadAloudSpeed(1.25);
    useSettingsStore.getState().setReadAloudQuality('fast');
    expect(useSettingsStore.getState().readAloudSpeed).toBe(1.25);
    expect(useSettingsStore.getState().readAloudQuality).toBe('fast');
  });

  it('ignores a speed or quality it does not offer', () => {
    useSettingsStore.getState().setReadAloudSpeed(2);
    useSettingsStore.getState().setReadAloudQuality('ultra' as never);
    expect(useSettingsStore.getState().readAloudSpeed).toBe(1);
    expect(useSettingsStore.getState().readAloudQuality).toBe('balanced');
  });

  describe('a stored read-aloud speed', () => {
    const rehydrateWithSpeed = async (readAloudSpeed: unknown) => {
      await AsyncStorage.setItem(
        'app-settings',
        JSON.stringify({ state: { readAloudSpeed }, version: 0 })
      );
      await useSettingsStore.persist.rehydrate();
      return useSettingsStore.getState().readAloudSpeed;
    };

    it('comes back as 1.5 when it was above the maximum', async () => {
      expect(await rehydrateWithSpeed(2)).toBe(1.5);
    });

    it('snaps to the nearest speed on offer', async () => {
      expect(await rehydrateWithSpeed(1.1)).toBe(1);
      expect(await rehydrateWithSpeed(0.2)).toBe(0.75);
    });

    it('falls back to normal speed when it is not a number', async () => {
      expect(await rehydrateWithSpeed('fast')).toBe(1);
    });

    it('keeps a speed on offer', async () => {
      expect(await rehydrateWithSpeed(1.25)).toBe(1.25);
    });
  });

  describe('a stored read-aloud quality', () => {
    const rehydrateWithQuality = async (readAloudQuality: unknown) => {
      useSettingsStore.setState({ readAloudQuality: 'balanced' });
      await AsyncStorage.setItem(
        'app-settings',
        JSON.stringify({ state: { readAloudQuality }, version: 0 })
      );
      await useSettingsStore.persist.rehydrate();
      return useSettingsStore.getState().readAloudQuality;
    };

    it.each(['ultra', 4, null, 'constructor'])(
      'falls back to auto when it is %p, which is not a choice on offer',
      async (stored) => {
        expect(await rehydrateWithQuality(stored)).toBe('auto');
      }
    );

    it.each(['auto', 'fast', 'balanced', 'best'])(
      'keeps %p',
      async (stored) => {
        expect(await rehydrateWithQuality(stored)).toBe(stored);
      }
    );
  });

  it('drops the engine choice and fault list an earlier version stored', async () => {
    await AsyncStorage.setItem(
      'app-settings',
      JSON.stringify({
        state: {
          readAloudSpeed: 1.25,
          readAloudEngine: 'gpu',
          readAloudFailedEngines: ['cpu'],
          readAloudEngineTrialNoticeShown: true,
          readAloudSpeedByConfig: { 'cpu:balanced': 0.5 },
        },
        version: 0,
      })
    );
    await useSettingsStore.persist.rehydrate();
    const state = useSettingsStore.getState();
    expect(state.readAloudSpeed).toBe(1.25);
    expect(state.readAloudSpeedByConfig).toEqual({ 'cpu:balanced': 0.5 });
    expect(state).not.toHaveProperty('readAloudEngine');
    expect(state).not.toHaveProperty('readAloudFailedEngines');
    expect(state).not.toHaveProperty('readAloudEngineTrialNoticeShown');
  });

  it('persists the read-aloud choices', async () => {
    useSettingsStore.getState().setReadAloudSpeed(1.5);
    useSettingsStore.getState().setReadAloudQuality('best');
    const stored = JSON.parse(
      (await AsyncStorage.getItem('app-settings')) ?? '{}'
    );
    expect(stored.state.readAloudSpeed).toBe(1.5);
    expect(stored.state.readAloudQuality).toBe('best');
  });

  it('remembers one voice per language and forgets a removed one', () => {
    const { setReadAloudVoice, forgetReadAloudVoice } =
      useSettingsStore.getState();
    setReadAloudVoice('en', 'custom:abc');
    setReadAloudVoice('de', 'de_male_standard');
    expect(useSettingsStore.getState().readAloudVoices).toEqual({
      en: 'custom:abc',
      de: 'de_male_standard',
    });

    forgetReadAloudVoice('custom:abc');
    expect(useSettingsStore.getState().readAloudVoices).toEqual({
      de: 'de_male_standard',
    });
  });

  it('persists the voice choices', async () => {
    useSettingsStore.getState().setReadAloudVoice('pl', 'pl_male_standard');
    const stored = JSON.parse(
      (await AsyncStorage.getItem('app-settings')) ?? '{}'
    );
    expect(stored.state.readAloudVoices).toEqual({ pl: 'pl_male_standard' });
  });

  it('does not read new answers automatically until asked, and keeps the choice', async () => {
    expect(useSettingsStore.getInitialState().readAloudAuto).toBe(false);
    useSettingsStore.getState().setReadAloudAuto(true);
    expect(useSettingsStore.getState().readAloudAuto).toBe(true);
    const stored = JSON.parse(
      (await AsyncStorage.getItem('app-settings')) ?? '{}'
    );
    expect(stored.state.readAloudAuto).toBe(true);
  });

  describe('read-aloud speed', () => {
    const KEY = 'ios:balanced';
    const record = (...readings: number[]) =>
      readings.forEach((reading) =>
        useSettingsStore.getState().recordReadAloudSpeed(KEY, reading)
      );
    const state = () => useSettingsStore.getState();

    beforeEach(() => {
      useSettingsStore.setState({
        readAloudSpeedByConfig: {},
        readAloudSpeedClassByConfig: {},
      });
    });

    it('stores the first reading as it is and classifies it plainly', () => {
      record(0.85);
      expect(state().readAloudSpeedByConfig[KEY]).toBe(0.85);
      expect(state().readAloudSpeedClassByConfig[KEY]).toEqual({
        factor: 0.85,
        speedClass: 'slow',
      });
    });

    it('averages each new reading with the stored value', () => {
      record(1, 0.4);
      expect(state().readAloudSpeedByConfig[KEY]).toBeCloseTo(0.7, 10);
    });

    it('keeps the class steady across readings around the threshold', () => {
      record(0.85, 0.78, 0.86, 0.79);
      expect(state().readAloudSpeedClassByConfig[KEY]?.speedClass).toBe('slow');
    });

    it('moves the class after a genuine change', () => {
      record(0.85, 0.4, 0.4);
      expect(state().readAloudSpeedClassByConfig[KEY]?.speedClass).toBe('good');
    });

    it.each([Number.NaN, Number.POSITIVE_INFINITY, -0.5])(
      'ignores the unusable factor %p',
      (factor) => {
        record(0.85);
        record(factor);
        expect(state().readAloudSpeedByConfig[KEY]).toBe(0.85);
        expect(state().readAloudSpeedClassByConfig[KEY]?.factor).toBe(0.85);
      }
    );

    it('lets the notices be shown again once the speed is forgotten', () => {
      useSettingsStore.setState({
        readAloudSlowNoticeShown: true,
        readAloudTooSlowNoticeShown: true,
      });
      state().forgetReadAloudSpeed(KEY);
      expect(state().readAloudSlowNoticeShown).toBe(false);
      expect(state().readAloudTooSlowNoticeShown).toBe(false);
    });

    it('forgets the factor and the class together', () => {
      record(0.85);
      state().forgetReadAloudSpeed(KEY);
      expect(state().readAloudSpeedByConfig[KEY]).toBeUndefined();
      expect(state().readAloudSpeedClassByConfig[KEY]).toBeUndefined();
    });

    it('persists the class next to the factor', async () => {
      record(0.85);
      await state().hasHydrated;
      const stored = await AsyncStorage.getItem('app-settings');
      expect(
        JSON.parse(stored ?? '{}').state.readAloudSpeedClassByConfig
      ).toEqual({
        [KEY]: { factor: 0.85, speedClass: 'slow' },
      });
    });
  });
});

describe('haptics setting', () => {
  beforeEach(() => {
    (Settings.enableHaptics as jest.Mock).mockClear();
    (AsyncStorage.setItem as jest.Mock).mockClear();
  });

  it('is on by default', () => {
    expect(useSettingsStore.getInitialState().hapticsEnabled).toBe(true);
  });

  it('switches the haptics engine off and persists the choice when toggled off', async () => {
    useSettingsStore.getState().setHapticsEnabled(false);

    expect(Settings.enableHaptics).toHaveBeenCalledWith(false);
    expect(useSettingsStore.getState().hapticsEnabled).toBe(false);
    await Promise.resolve();
    const persisted = (AsyncStorage.setItem as jest.Mock).mock.calls.at(-1);
    expect(JSON.parse(persisted[1]).state.hapticsEnabled).toBe(false);
  });

  it('switches the haptics engine back on when toggled on', () => {
    useSettingsStore.getState().setHapticsEnabled(false);
    (Settings.enableHaptics as jest.Mock).mockClear();
    useSettingsStore.getState().setHapticsEnabled(true);

    expect(Settings.enableHaptics).toHaveBeenCalledWith(true);
  });

  it('applies a stored off value to the haptics engine at hydration', async () => {
    await AsyncStorage.setItem(
      'app-settings',
      JSON.stringify({ state: { hapticsEnabled: false }, version: 0 })
    );
    (Settings.enableHaptics as jest.Mock).mockClear();

    await useSettingsStore.persist.rehydrate();

    expect(Settings.enableHaptics).toHaveBeenCalledWith(false);
    expect(useSettingsStore.getState().hapticsEnabled).toBe(false);
  });

  it('keeps haptics on at hydration when nothing is stored', async () => {
    await AsyncStorage.removeItem('app-settings');
    useSettingsStore.setState({ hapticsEnabled: true });
    (Settings.enableHaptics as jest.Mock).mockClear();

    await useSettingsStore.persist.rehydrate();

    expect(Settings.enableHaptics).toHaveBeenLastCalledWith(true);
  });
});

describe('conversation memory persistence', () => {
  const STORAGE_KEY = 'app-settings';

  const seedStorage = (state: Record<string, unknown>, version = 0) =>
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ state, version }));

  const flushWrites = () => new Promise((resolve) => setTimeout(resolve, 0));

  const storedMemory = async () => {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return JSON.parse(raw ?? '{}').state.conversationMemory;
  };

  beforeEach(async () => {
    await AsyncStorage.clear();
    useSettingsStore.setState({ conversationMemory: 'auto' });
  });

  it('writes the chosen level to storage as soon as it is set', async () => {
    useSettingsStore.getState().setConversationMemory('high');
    await flushWrites();
    expect(await storedMemory()).toBe('high');
  });

  it('restores the stored level on rehydrate', async () => {
    await seedStorage({ conversationMemory: 'low' });
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().conversationMemory).toBe('low');
    expect(useSettingsStore.getState().hasHydrated).toBe(true);
  });

  it('round-trips through a fresh store as an app restart would', async () => {
    useSettingsStore.getState().setConversationMemory('high');
    await flushWrites();
    const persistedBytes = await AsyncStorage.getItem(STORAGE_KEY);
    let restarted: typeof useSettingsStore | undefined;
    jest.isolateModules(() => {
      const freshStorage = require('@react-native-async-storage/async-storage')
        .default as typeof AsyncStorage;
      freshStorage.setItem(STORAGE_KEY, persistedBytes ?? '');
      restarted = require('../store/settingsStore').useSettingsStore;
    });
    await flushWrites();
    expect(restarted?.getState().hasHydrated).toBe(true);
    expect(restarted?.getState().conversationMemory).toBe('high');
  });

  it('gives an install with no stored value the auto level', async () => {
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().conversationMemory).toBe('auto');
  });

  it('gives an install that predates the field the auto level', async () => {
    await seedStorage({ themePreference: 'dark' });
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().conversationMemory).toBe('auto');
    expect(useSettingsStore.getState().themePreference).toBe('dark');
  });

  it.each(['huge', 3, null, ''])(
    'falls back to auto for the invalid stored value %p',
    async (invalid) => {
      await seedStorage({ conversationMemory: invalid });
      await useSettingsStore.persist.rehydrate();
      expect(useSettingsStore.getState().conversationMemory).toBe('auto');
    }
  );
});

describe('dictation language persistence', () => {
  const STORAGE_KEY = 'app-settings';

  const flushWrites = () => new Promise((resolve) => setTimeout(resolve, 0));

  const storedDictationLanguage = async () => {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return JSON.parse(raw ?? '{}').state.dictationLanguage;
  };

  beforeEach(async () => {
    await AsyncStorage.clear();
    useSettingsStore.setState({ dictationLanguage: 'phone' });
  });

  it('follows the phone language until the user picks one', () => {
    expect(useSettingsStore.getInitialState().dictationLanguage).toBe('phone');
  });

  it('remembers the picked language across launches', async () => {
    useSettingsStore.getState().setDictationLanguage('pl');
    await flushWrites();

    expect(await storedDictationLanguage()).toBe('pl');
    const persistedBytes = await AsyncStorage.getItem(STORAGE_KEY);

    useSettingsStore.setState({ dictationLanguage: 'phone' });
    await AsyncStorage.setItem(STORAGE_KEY, persistedBytes ?? '');
    await useSettingsStore.persist.rehydrate();

    expect(useSettingsStore.getState().dictationLanguage).toBe('pl');
  });

  it('goes back to the phone language when the stored value is not a language', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { dictationLanguage: 'xx' }, version: 0 })
    );

    await useSettingsStore.persist.rehydrate();

    expect(useSettingsStore.getState().dictationLanguage).toBe('phone');
  });

  it('goes back to the phone language when the stored language is no longer offered', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { dictationLanguage: 'hi' }, version: 0 })
    );

    await useSettingsStore.persist.rehydrate();

    expect(useSettingsStore.getState().dictationLanguage).toBe('phone');
  });

  it('starts settings saved before this setting existed on the phone language', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ state: { hapticsEnabled: true }, version: 0 })
    );

    await useSettingsStore.persist.rehydrate();

    expect(useSettingsStore.getState().dictationLanguage).toBe('phone');
  });
});
