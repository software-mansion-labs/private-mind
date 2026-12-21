import {
  CUSTOM_VOICE_PROMPTS,
  READ_ALOUD_LANGUAGES,
} from '../constants/read-aloud';

const MIN_WORDS = 10;
const MAX_WORDS = 17;
const MIN_SENTENCES = 2;
const MAX_SENTENCES = 2;
const DIGIT = /\d/;
const SENTENCE_END = /[.!?](?=\s|$)/g;

describe.each(READ_ALOUD_LANGUAGES)(
  'the suggested prompt in %s',
  (language) => {
    const prompt = CUSTOM_VOICE_PROMPTS[language];

    it('is short enough to say in a few seconds', () => {
      const words = prompt.split(/\s+/).length;
      expect(words).toBeGreaterThanOrEqual(MIN_WORDS);
      expect(words).toBeLessThanOrEqual(MAX_WORDS);
    });

    it('is two short whole sentences', () => {
      const sentences = prompt.match(SENTENCE_END)?.length ?? 0;
      expect(sentences).toBeGreaterThanOrEqual(MIN_SENTENCES);
      expect(sentences).toBeLessThanOrEqual(MAX_SENTENCES);
      expect(/[.?]$/.test(prompt.trim())).toBe(true);
    });

    it('has no numbers to read out', () => {
      expect(prompt).not.toMatch(DIGIT);
    });
  }
);
