import { splitSpeechOpener } from '../utils/speechOpener';
import { OPENER_MAX_CHARACTERS } from '../constants/read-aloud';

const words = (text: string) => text.split(/\s+/).filter(Boolean).join(' ');

const reassembled = (text: string) => {
  const { opener, rest } = splitSpeechOpener(text);
  return words(`${opener} ${rest}`);
};

describe('splitSpeechOpener', () => {
  it('keeps a short text as one chunk', () => {
    expect(splitSpeechOpener('Hello there. How are you?')).toEqual({
      opener: 'Hello there. How are you?',
      rest: '',
    });
  });

  it('keeps a one-word text as one chunk', () => {
    expect(splitSpeechOpener('Hello')).toEqual({ opener: 'Hello', rest: '' });
  });

  it('takes whole sentences up to the cap as the opener', () => {
    const text =
      'The first sentence is short. The second one is a bit longer than it. A third sentence follows after that, with more words to say.';
    const { opener, rest } = splitSpeechOpener(text);
    expect(opener).toBe(
      'The first sentence is short. The second one is a bit longer than it.'
    );
    expect(rest).toBe(
      'A third sentence follows after that, with more words to say.'
    );
  });

  it('splits Polish text after the first sentence', () => {
    const text =
      'Dzień dobry, to jest pierwsze zdanie odpowiedzi, które jest dość długie i ma sporo słów. Drugie zdanie opisuje dalszy ciąg całej historii.';
    const { opener, rest } = splitSpeechOpener(text);
    expect(opener.endsWith('słów.')).toBe(true);
    expect(rest.startsWith('Drugie')).toBe(true);
  });

  it('splits German text after the first sentence', () => {
    const text =
      'Das ist der erste Satz der Antwort und er ist ziemlich lang geworden. Der zweite Satz erklärt den Rest der ganzen Geschichte.';
    const { opener, rest } = splitSpeechOpener(text);
    expect(opener.endsWith('geworden.')).toBe(true);
    expect(rest.startsWith('Der zweite')).toBe(true);
  });

  it.each([
    [
      'e.g.',
      'You can use many tools, e.g. Python or Rust for scripting small helpers around the house. Then continue.',
    ],
    [
      'Dr.',
      'We spoke with Dr. Smith about the results of the long study over the whole winter. Then more.',
    ],
    [
      'np.',
      'Można użyć wielu narzędzi, np. Pythona albo Rusta do skryptów w domu przez całą zimę. Potem dalej.',
    ],
  ])('does not split after the abbreviation %s', (abbreviation, text) => {
    const { opener } = splitSpeechOpener(text);
    expect(opener.endsWith(abbreviation)).toBe(false);
    expect(opener.length).toBeLessThanOrEqual(OPENER_MAX_CHARACTERS);
  });

  it('does not split inside a decimal number', () => {
    const text =
      'The value of the constant is about 3.5 which is reasonably close to the real one in practice for us. Next.';
    const { opener, rest } = splitSpeechOpener(text);
    expect(opener).not.toMatch(/3$/);
    expect(rest).not.toMatch(/^5/);
  });

  it('does not cut between a number and its unit', () => {
    const text =
      'The cable that we bought yesterday for the office is exactly 25 meters long and works very well with it.';
    const { opener, rest } = splitSpeechOpener(text);
    expect(opener).not.toMatch(/25$/);
    expect(rest).not.toMatch(/^meters/);
  });

  it('does not treat a German ordinal as a sentence end', () => {
    const text =
      'Wir treffen uns am 3. Mai im Büro der Firma, um alles zu besprechen und dann gemeinsam Mittag zu essen.';
    expect(splitSpeechOpener(text).opener).not.toMatch(/3\.$/);
  });

  it('treats an ellipsis followed by a capital as a sentence end', () => {
    const text =
      'Well, I was thinking about this for quite a while… And then something happened that I did not expect at all.';
    expect(splitSpeechOpener(text).opener).toMatch(/while…$/);
  });

  it('does not split at an ellipsis followed by lowercase', () => {
    const text =
      'Well, I was thinking about this for quite a while… and then something happened that I did not expect at all.';
    expect(splitSpeechOpener(text).opener).not.toMatch(/while…$/);
  });

  it('cuts a 300 character first sentence at the last clause mark under the cap', () => {
    const text = `${'This opening sentence keeps going on and on, '}${'with so many words that it can never end soon enough for anyone to hear it '.repeat(3)}at all.`;
    expect(text.length).toBeGreaterThan(200);
    const { opener, rest } = splitSpeechOpener(text);
    expect(opener).toBe('This opening sentence keeps going on and on,');
    expect(rest.startsWith('with so many')).toBe(true);
  });

  it('cuts a long sentence without clause marks at a word under the cap', () => {
    const text = 'word '.repeat(80).trim();
    const { opener, rest } = splitSpeechOpener(text);
    expect(opener.length).toBeLessThanOrEqual(OPENER_MAX_CHARACTERS);
    expect(opener.length).toBeGreaterThan(OPENER_MAX_CHARACTERS - 10);
    expect(rest.length).toBeGreaterThan(0);
  });

  it('keeps a long text without any space as one chunk', () => {
    const text = 'x'.repeat(200);
    expect(splitSpeechOpener(text)).toEqual({ opener: text, rest: '' });
  });

  it.each([
    'The first sentence is short. The second one is a bit longer than it. A third sentence follows after that, with more words to say.',
    'Dzień dobry, to jest pierwsze zdanie odpowiedzi, które jest dość długie i ma sporo słów. Drugie zdanie opisuje dalszy ciąg.',
    'Das ist der erste Satz der Antwort und er ist ziemlich lang geworden.   Der zweite\nSatz erklärt den Rest der Geschichte.',
    `${'a very long sentence without end '.repeat(12)}`,
    'Short.',
    '',
  ])('loses and repeats no word: %#', (text) => {
    expect(reassembled(text)).toBe(words(text));
  });
});
