import { getLocales } from 'expo-localization';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deviceReadAloudLanguage } from '../store/readAloudVoicesLanguageStore';

const phoneBeforeTests = getLocales();

const phoneIn = (languageCode: string): ReturnType<typeof getLocales> => [
  { ...phoneBeforeTests[0]!, languageCode, languageTag: languageCode },
];

afterEach(() => {
  jest.mocked(getLocales).mockReturnValue(phoneBeforeTests);
});

describe('deviceReadAloudLanguage', () => {
  it('starts on the phone language when Reverb speaks it', () => {
    jest.mocked(getLocales).mockReturnValue(phoneIn('pl'));
    expect(deviceReadAloudLanguage()).toBe('pl');
  });

  it('falls back to English for a language Reverb does not speak', () => {
    jest.mocked(getLocales).mockReturnValue(phoneIn('nl'));
    expect(deviceReadAloudLanguage()).toBe('en');
  });

  it('falls back to English when the phone reports no language', () => {
    jest
      .mocked(getLocales)
      .mockReturnValue([{ ...phoneBeforeTests[0]!, languageCode: null }]);
    expect(deviceReadAloudLanguage()).toBe('en');
  });

  it('opens the store on the phone language', () => {
    jest.isolateModules(() => {
      const localization = require('expo-localization');
      jest.mocked(localization.getLocales).mockReturnValue(phoneIn('de'));
      const {
        useReadAloudVoicesLanguageStore,
      } = require('../store/readAloudVoicesLanguageStore');
      expect(useReadAloudVoicesLanguageStore.getState().language).toBe('de');
    });
  });

  it('keeps the language chosen before a restart', async () => {
    await AsyncStorage.setItem(
      'read-aloud-voices-language',
      JSON.stringify({ state: { language: 'it' }, version: 1 })
    );
    const {
      useReadAloudVoicesLanguageStore,
    } = require('../store/readAloudVoicesLanguageStore');
    await useReadAloudVoicesLanguageStore.persist.rehydrate();
    expect(useReadAloudVoicesLanguageStore.getState().language).toBe('it');
  });

  it('ignores a saved language Reverb no longer speaks', async () => {
    await AsyncStorage.setItem(
      'read-aloud-voices-language',
      JSON.stringify({ state: { language: 'nl' }, version: 1 })
    );
    const {
      useReadAloudVoicesLanguageStore,
    } = require('../store/readAloudVoicesLanguageStore');
    useReadAloudVoicesLanguageStore.setState({ language: 'en' });
    await useReadAloudVoicesLanguageStore.persist.rehydrate();
    expect(useReadAloudVoicesLanguageStore.getState().language).toBe('en');
  });
});
