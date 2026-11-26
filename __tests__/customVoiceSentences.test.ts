import {
  CUSTOM_VOICE_SENTENCES,
  READ_ALOUD_LANGUAGES,
} from '../constants/read-aloud';

const MIN_WORDS = 12;
const MAX_WORDS = 18;
const MIN_SENTENCES = 2;
const MAX_SENTENCES = 2;
const DIGIT = /\d/;
const SENTENCE_END = /[.!?](?=\s|$)/g;

describe.each(READ_ALOUD_LANGUAGES)(
  'the sentence to read in %s',
  (language) => {
    const sentence = CUSTOM_VOICE_SENTENCES[language];

    it('takes about five to seven seconds to read', () => {
      const words = sentence.split(/\s+/).length;
      expect(words).toBeGreaterThanOrEqual(MIN_WORDS);
      expect(words).toBeLessThanOrEqual(MAX_WORDS);
    });

    it('is two short whole sentences', () => {
      const sentences = sentence.match(SENTENCE_END)?.length ?? 0;
      expect(sentences).toBeGreaterThanOrEqual(MIN_SENTENCES);
      expect(sentences).toBeLessThanOrEqual(MAX_SENTENCES);
      expect(sentence.trim().endsWith('.')).toBe(true);
    });

    it('has no numbers to read out', () => {
      expect(sentence).not.toMatch(DIGIT);
    });
  }
);
