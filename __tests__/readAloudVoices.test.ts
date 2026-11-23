import { READ_ALOUD_LANGUAGES } from '../constants/read-aloud';
import {
  chosenVoiceKey,
  customVoiceId,
  customVoiceKey,
  isCustomVoiceKey,
  presetVoiceLabel,
  presetVoicesFor,
  previewPlanFor,
} from '../utils/readAloudVoices';

describe('presetVoicesFor', () => {
  it('lists only the voices of the language, by their name prefix', () => {
    expect(presetVoicesFor('en')).toEqual([
      'en_female_narrator',
      'en_female_whisper',
      'en_male_angry',
      'en_male_narrator_1',
      'en_male_narrator_2',
    ]);
    expect(presetVoicesFor('pl')).toEqual(['pl_male_standard']);
  });

  it('offers at least one voice in every language', () => {
    READ_ALOUD_LANGUAGES.forEach((language) => {
      expect(presetVoicesFor(language).length).toBeGreaterThan(0);
    });
  });
});

describe('presetVoiceLabel', () => {
  it('turns a preset name into gender and style', () => {
    expect(presetVoiceLabel('de_female_standard')).toBe('Female · standard');
    expect(presetVoiceLabel('en_male_narrator_1')).toBe('Male · narrator 1');
    expect(presetVoiceLabel('it_male_expressive')).toBe('Male · expressive');
  });
});

describe('custom voice keys', () => {
  it('round-trips an id through its key', () => {
    const key = customVoiceKey('k3j2');
    expect(isCustomVoiceKey(key)).toBe(true);
    expect(customVoiceId(key)).toBe('k3j2');
    expect(isCustomVoiceKey('en_female_narrator')).toBe(false);
  });
});

describe('chosenVoiceKey', () => {
  it('falls back to the default voice of the language', () => {
    expect(chosenVoiceKey('fr', {})).toBe('fr_female_standard');
  });

  it('returns the choice made for that language', () => {
    expect(chosenVoiceKey('fr', { fr: 'fr_male_standard' })).toBe(
      'fr_male_standard'
    );
  });

  it('ignores a choice made for another language', () => {
    expect(chosenVoiceKey('fr', { fr: 'pl_male_standard' })).toBe(
      'fr_female_standard'
    );
  });
});

describe('previewPlanFor', () => {
  it('speaks a sentence in the language with the given voice', () => {
    const plan = previewPlanFor('de', 'de_male_standard');
    expect(plan.language).toBe('de');
    expect(plan.voice).toBe('de_male_standard');
    expect(plan.text.length).toBeGreaterThan(10);
  });
});
