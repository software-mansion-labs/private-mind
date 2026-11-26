import type { ReverbLanguage } from 'react-native-executorch';
import {
  comparableWords,
  heardReading,
  heardSpeech,
  readingVerdict,
  readsAsWritten,
  transcribesConsistently,
  whisperLanguageFor,
} from '../utils/voiceTranscript';
import {
  CUSTOM_VOICE_SENTENCES,
  READ_ALOUD_LANGUAGES,
  TRANSCRIPT_MAX_WORD_ERROR_RATE,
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

describe('readsAsWritten', () => {
  const sentence = CUSTOM_VOICE_SENTENCES.en;
  const words = sentence.split(' ');
  const asRead = (...edited: string[][]) => edited.flat().join(' ');
  const middle = Math.floor(words.length / 2);

  it('accepts a reading of the exact sentence', () => {
    expect(readsAsWritten(sentence, sentence)).toBe(true);
    expect(
      readsAsWritten(sentence, sentence.toUpperCase().replace(/[.,]/g, ''))
    ).toBe(true);
  });

  it('accepts one word Whisper heard wrong', () => {
    expect(
      readsAsWritten(sentence, sentence.replace('hot cup', 'hot mug'))
    ).toBe(true);
  });

  it('accepts as many slips as the strict rate allows on the longest sentence and no more', () => {
    const tolerated = Math.floor(words.length * TRANSCRIPT_MAX_WORD_ERROR_RATE);
    const withSlips = (count: number) =>
      words
        .map((word, i) => (i >= middle && i < middle + count ? 'banana' : word))
        .join(' ');
    expect(readsAsWritten(sentence, withSlips(tolerated))).toBe(true);
    expect(readsAsWritten(sentence, withSlips(tolerated + 1))).toBe(false);
  });

  it('rejects a reading that skipped a clause', () => {
    expect(
      readsAsWritten(
        sentence,
        sentence.replace(' and listen to the birds outside', '')
      )
    ).toBe(false);
  });

  it('rejects a single skipped or added word in the middle', () => {
    expect(
      readsAsWritten(
        sentence,
        asRead(words.slice(0, middle), words.slice(middle + 1))
      )
    ).toBe(false);
    expect(
      readsAsWritten(
        sentence,
        asRead(words.slice(0, middle), ['um'], words.slice(middle))
      )
    ).toBe(false);
  });

  it('rejects words said before the sentence starts or after it ends', () => {
    expect(readsAsWritten(sentence, `Okay. ${sentence}`)).toBe(false);
    expect(readsAsWritten(sentence, `${sentence} Thank you.`)).toBe(false);
  });

  it('rejects a reading missing the first or the last words', () => {
    expect(readsAsWritten(sentence, asRead(words.slice(1)))).toBe(false);
    expect(readsAsWritten(sentence, asRead(words.slice(0, -1)))).toBe(false);
  });

  it('rejects a first or last word cut short at the edge of the clip', () => {
    expect(readsAsWritten(sentence, sentence.replace('Every', 'Very'))).toBe(
      false
    );
    expect(readsAsWritten(sentence, sentence.replace('my day', 'my da'))).toBe(
      false
    );
  });

  it('accepts a misspelt or inflected word anywhere, the edges included', () => {
    expect(
      readsAsWritten(sentence, sentence.replace('my day', 'my days'))
    ).toBe(true);
    expect(
      readsAsWritten(
        'Każdego ranka otwieram okno i słucham ptaków. Potem robię sobie gorącą kawę.',
        'Każdego ręka otwieram okno i słucham ptaków, potem robię sobie gorąco kawę.'
      )
    ).toBe(true);
  });

  it('accepts every language read exactly', () => {
    for (const language of READ_ALOUD_LANGUAGES) {
      const written = CUSTOM_VOICE_SENTENCES[language];
      expect(readsAsWritten(written, written.toLowerCase())).toBe(true);
    }
  });
});

describe('readingVerdict', () => {
  const sentence =
    'Every morning I open the window and listen to the birds. Then I make some coffee.';
  const words = sentence.split(' ');

  it('matches the whole sentence however fast or slow it was read', () => {
    expect(readingVerdict(sentence, sentence)).toBe('matches');
    expect(
      readingVerdict(sentence, sentence.replace('birds. Then', 'birds, then'))
    ).toBe('matches');
  });

  it('says the reading stopped early when the last words are missing', () => {
    expect(readingVerdict(sentence, words.slice(0, -3).join(' '))).toBe(
      'stops-early'
    );
    expect(
      readingVerdict(sentence, words.slice(0, words.length / 2).join(' '))
    ).toBe('stops-early');
  });

  it('says a different sentence of the same length differs', () => {
    expect(
      readingVerdict(
        sentence,
        'Last summer we rented a small boat and sailed along the coast. Nobody wanted to leave.'
      )
    ).toBe('differs');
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

describe('transcribesConsistently', () => {
  const whole = 'Good morning, everyone. Today we talk about the weather.';

  it('accepts halves that add up to the whole transcript', () => {
    expect(
      transcribesConsistently(whole, [
        'Good morning, everyone.',
        'today we talk about the weather',
      ])
    ).toBe(true);
  });

  it('ignores the notes Whisper writes for silence in a half', () => {
    expect(
      transcribesConsistently(whole, [
        'Good morning, everyone. [BLANK_AUDIO]',
        'Today we talk about the weather.',
      ])
    ).toBe(true);
  });

  it('rejects halves that heard a word the whole did not', () => {
    expect(
      transcribesConsistently(whole, [
        'Good morning, everyone.',
        'So today we talk about the weather.',
      ])
    ).toBe(false);
  });

  it('rejects halves that heard different words', () => {
    expect(
      transcribesConsistently(whole, [
        'Good morning, every one.',
        'Today we walk about the feather.',
      ])
    ).toBe(false);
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
