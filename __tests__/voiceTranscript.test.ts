import type { ReverbLanguage } from 'react-native-executorch';
import {
  comparableWords,
  heardReading,
  whisperLanguageFor,
} from '../utils/read-aloud/custom-voice/voiceTranscript';
import { READ_ALOUD_LANGUAGES } from '../constants/read-aloud';

describe('whisperLanguageFor', () => {
  it('checks every language a voice can be made in', () => {
    for (const language of READ_ALOUD_LANGUAGES) {
      expect(whisperLanguageFor(language)).toBe(language);
    }
  });

  it('gives nothing for a language without a Whisper mapping', () => {
    expect(whisperLanguageFor('xx' as ReverbLanguage)).toBeNull();
  });
});

describe('comparableWords', () => {
  it('ignores case, punctuation, accents and spacing', () => {
    expect(comparableWords("  C'est   le MOMENT, le plus «calme»!")).toEqual(
      comparableWords('c’est le moment le plus calme')
    );
    expect(comparableWords('Każdego ranka')).toEqual(['kazdego', 'ranka']);
  });
});

describe('heardReading', () => {
  it('keeps a short reading from a long, slow recording', () => {
    expect(heardReading('Good morning to you.')).toBe('Good morning to you.');
  });

  it('rejects silence notes and loops', () => {
    expect(heardReading('[BLANK_AUDIO]')).toBeNull();
    expect(
      heardReading('Thank you so much. Thank you so much. Thank you so much.')
    ).toBeNull();
  });
});
