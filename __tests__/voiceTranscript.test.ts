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
  TRANSCRIPT_MAX_WORD_ERROR_RATE_BY_LANGUAGE,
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
    expect(readsAsWritten(sentence, sentence, 'en')).toBe(true);
    expect(
      readsAsWritten(
        sentence,
        sentence.toUpperCase().replace(/[.,]/g, ''),
        'en'
      )
    ).toBe(true);
  });

  it('accepts one word Whisper heard wrong', () => {
    expect(
      readsAsWritten(sentence, sentence.replace('a cup', 'a mug'), 'en')
    ).toBe(true);
  });

  it('accepts as many slips as the strict rate allows on the longest sentence and no more', () => {
    const tolerated = Math.floor(words.length * TRANSCRIPT_MAX_WORD_ERROR_RATE);
    const withSlips = (count: number) =>
      words
        .map((word, i) => (i >= middle && i < middle + count ? 'banana' : word))
        .join(' ');
    expect(readsAsWritten(sentence, withSlips(tolerated), 'en')).toBe(true);
    expect(readsAsWritten(sentence, withSlips(tolerated + 1), 'en')).toBe(
      false
    );
  });

  it('rejects a reading that skipped a clause', () => {
    expect(
      readsAsWritten(
        sentence,
        sentence.replace(' and listen to the birds', ''),
        'en'
      )
    ).toBe(false);
  });

  it('rejects a single skipped or added word in the middle', () => {
    expect(
      readsAsWritten(
        sentence,
        asRead(words.slice(0, middle), words.slice(middle + 1)),
        'en'
      )
    ).toBe(false);
    expect(
      readsAsWritten(
        sentence,
        asRead(words.slice(0, middle), ['um'], words.slice(middle)),
        'en'
      )
    ).toBe(false);
  });

  it('rejects words said before the sentence starts or after it ends', () => {
    expect(readsAsWritten(sentence, `Okay. ${sentence}`, 'en')).toBe(false);
    expect(readsAsWritten(sentence, `${sentence} Thank you.`, 'en')).toBe(
      false
    );
  });

  it('rejects a reading missing the first or the last words', () => {
    expect(readsAsWritten(sentence, asRead(words.slice(1)), 'en')).toBe(false);
    expect(readsAsWritten(sentence, asRead(words.slice(0, -1)), 'en')).toBe(
      false
    );
  });

  it('rejects a first or last word cut short at the edge of the clip', () => {
    expect(
      readsAsWritten(sentence, sentence.replace('Every', 'Very'), 'en')
    ).toBe(false);
    expect(
      readsAsWritten(sentence, sentence.replace('of coffee', 'of cof'), 'en')
    ).toBe(false);
  });

  it('accepts a misspelt or inflected word anywhere, the edges included', () => {
    expect(
      readsAsWritten(
        sentence,
        sentence.replace('of coffee', 'of coffees'),
        'en'
      )
    ).toBe(true);
    expect(
      readsAsWritten(
        'Każdego ranka otwieram okno i słucham ptaków. Potem robię sobie gorącą kawę.',
        'Każdego ręka otwieram okno i słucham ptaków, potem robię sobie gorąco kawę.',
        'pl'
      )
    ).toBe(true);
  });

  it('accepts every language read exactly', () => {
    for (const language of READ_ALOUD_LANGUAGES) {
      const written = CUSTOM_VOICE_SENTENCES[language];
      expect(readsAsWritten(written, written.toLowerCase(), language)).toBe(
        true
      );
    }
  });
});

describe('readingVerdict', () => {
  const sentence =
    'Every morning I open the window and listen to the birds. Then I make some coffee.';
  const words = sentence.split(' ');

  it('matches the whole sentence however fast or slow it was read', () => {
    expect(readingVerdict(sentence, sentence, 'en')).toBe('matches');
    expect(
      readingVerdict(
        sentence,
        sentence.replace('birds. Then', 'birds, then'),
        'en'
      )
    ).toBe('matches');
  });

  it('says the reading stopped early when the last words are missing', () => {
    expect(readingVerdict(sentence, words.slice(0, -3).join(' '), 'en')).toBe(
      'stops-early'
    );
    expect(
      readingVerdict(sentence, words.slice(0, words.length / 2).join(' '), 'en')
    ).toBe('stops-early');
  });

  it('says a different sentence of the same length differs', () => {
    expect(
      readingVerdict(
        sentence,
        'Last summer we rented a small boat and sailed along the coast. Nobody wanted to leave.',
        'en'
      )
    ).toBe('differs');
  });
});

describe('a Polish reading as Whisper small transcribed it', () => {
  const sentence = CUSTOM_VOICE_SENTENCES.pl;
  const words = sentence.split(' ');
  const middle = Math.floor(words.length / 2);
  const withMisheard = (count: number) =>
    words
      .map((word, i) => (i >= middle && i < middle + count ? 'banan' : word))
      .join(' ');

  it.each([
    [
      'read normally',
      'Każdego ranka otwieram okno i słucham ptaków, potem robię sobie gorąco kawy.',
    ],
    [
      'read slowly',
      'Każdego ręka otwieram okno i słucham ptaków, potem robię sobie gorąco kawy.',
    ],
    [
      'read with a pause in the middle',
      'Każdego ręka otwieram okno i słucham. Ptaków, potem robię sobie gorąco kawy.',
    ],
    [
      'read over background noise',
      'Każdego ranta otwieram w okno i słucham tato, potem robię sobie gorąco kawę.',
    ],
  ])('accepts the whole sentence %s', (_, heard) => {
    expect(readingVerdict(sentence, heard, 'pl')).toBe('matches');
  });

  it.each([
    ['halfway', 'Każdego ręka otwieram okno i słucham.'],
    [
      'three words before the end',
      'Każdego ręka otwieram okno i słucham ptaków, potem robię.',
    ],
    [
      'early over background noise',
      'Każdego ranta otwieram w okno i słucham tato.',
    ],
  ])('says a reading that stopped %s stops early', (_, heard) => {
    expect(readingVerdict(sentence, heard, 'pl')).toBe('stops-early');
  });

  it('says a different Polish sentence differs', () => {
    expect(
      readingVerdict(
        sentence,
        'Zeszłego lata wynajeliśmy utkę nad morzem, wieczorem piekliśmy ryby na plaży.',
        'pl'
      )
    ).toBe('differs');
  });

  it('tolerates a quarter of the words misheard, as Whisper small mishears Polish, and no more', () => {
    const tolerated = Math.floor(
      words.length * TRANSCRIPT_MAX_WORD_ERROR_RATE_BY_LANGUAGE.pl!
    );
    expect(readsAsWritten(sentence, withMisheard(tolerated), 'pl')).toBe(true);
    expect(readsAsWritten(sentence, withMisheard(tolerated + 1), 'pl')).toBe(
      false
    );
  });

  it('still rejects a reading that skipped a clause', () => {
    expect(
      readsAsWritten(sentence, sentence.replace(' i słucham ptaków', ''), 'pl')
    ).toBe(false);
    expect(
      readsAsWritten(sentence, sentence.replace(' Potem robię', ''), 'pl')
    ).toBe(false);
  });
});

describe('a single-letter word', () => {
  const sentence = CUSTOM_VOICE_SENTENCES.pl;

  it('counts as one misheard word when Whisper adds or drops it, since it is spoken joined to the next word', () => {
    expect(
      readsAsWritten(sentence, sentence.replace('okno', 'w okno'), 'pl')
    ).toBe(true);
    expect(
      readsAsWritten(sentence, sentence.replace('okno i', 'okno'), 'pl')
    ).toBe(true);
  });
});

describe('the word error budget', () => {
  it('tolerates at least one misheard word in every language', () => {
    for (const language of READ_ALOUD_LANGUAGES) {
      const words = CUSTOM_VOICE_SENTENCES[language].split(' ');
      const middle = Math.floor(words.length / 2);
      const heard = words
        .map((word, i) => (i === middle ? 'banan' : word))
        .join(' ');
      expect(
        readsAsWritten(CUSTOM_VOICE_SENTENCES[language], heard, language)
      ).toBe(true);
    }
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
