import type { ReverbLanguage } from 'react-native-executorch';
import {
  comparableWords,
  heardSpeech,
  recordingTranscript,
  whisperLanguageFor,
  wordErrorRate,
} from '../utils/voiceTranscript';
import {
  CUSTOM_VOICE_SENTENCES,
  READ_ALOUD_LANGUAGES,
  SENTENCE_MATCH_MAX_WORD_ERROR_RATE,
} from '../constants/read-aloud';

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

describe('wordErrorRate', () => {
  it('is zero for the same words written differently', () => {
    expect(
      wordErrorRate(
        CUSTOM_VOICE_SENTENCES.pl,
        CUSTOM_VOICE_SENTENCES.pl.toUpperCase().replace(/[.,]/g, '')
      )
    ).toBe(0);
  });

  it('counts substituted, missing and extra words against the sentence length', () => {
    expect(wordErrorRate('one two three four', 'one too three four')).toBe(
      0.25
    );
    expect(wordErrorRate('one two three four', 'one three four')).toBe(0.25);
    expect(wordErrorRate('one two three four', 'so one two three four')).toBe(
      0.25
    );
  });
});

describe('recordingTranscript', () => {
  const sentence = CUSTOM_VOICE_SENTENCES.en;
  const words = sentence.split(' ');
  const withWrongWords = (count: number) =>
    words.map((word, i) => (i < count ? 'banana' : word)).join(' ');
  const tolerated = Math.floor(
    words.length * SENTENCE_MATCH_MAX_WORD_ERROR_RATE
  );

  it('keeps the written sentence when the reading matches it closely', () => {
    expect(recordingTranscript(sentence, withWrongWords(tolerated))).toBe(
      sentence
    );
  });

  it('takes what was heard once the reading differs more', () => {
    const heard = withWrongWords(tolerated + 1);
    expect(recordingTranscript(sentence, heard)).toBe(heard);
  });

  it('keeps the written sentence when nothing was checked', () => {
    expect(recordingTranscript(sentence, null)).toBe(sentence);
  });
});

describe('heardSpeech', () => {
  it('drops the notes Whisper writes for non-speech', () => {
    expect(heardSpeech('[BLANK_AUDIO] Hello there, how are you?', 2)).toBe(
      'Hello there, how are you?'
    );
  });

  it('rejects text too short for the length of the clip', () => {
    expect(heardSpeech('Thank you.', 10)).toBeNull();
  });

  it('rejects a looping transcript', () => {
    expect(
      heardSpeech('Thank you so much. Thank you so much. Thank you so much.', 3)
    ).toBeNull();
  });

  it('accepts a reading of the sentence', () => {
    expect(heardSpeech(CUSTOM_VOICE_SENTENCES.de, 12)).toBe(
      CUSTOM_VOICE_SENTENCES.de
    );
  });
});
