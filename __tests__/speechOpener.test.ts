import { splitSpeechOpener } from '../utils/read-aloud/speechOpener';
import {
  OPENER_MAX_CHARACTERS,
  OPENER_MIN_CHARACTERS,
} from '../constants/read-aloud';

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

describe('splitSpeechOpener sentence ends', () => {
  const tail =
    ' Then the rest of the answer follows here with many more words than the cap allows for.';

  it.each(['ok', 'no', 'pl', 'al', 'st', 'tel', 'str'])(
    'treats %s. followed by a capital as a sentence end',
    (word) => {
      const text = `The answer to that question is simply ${word}.${tail}`;
      expect(splitSpeechOpener(text).opener).toBe(
        `The answer to that question is simply ${word}.`
      );
    }
  );

  it.each(['Dr.', 'Prof.', 'np.', 'bzw.'])(
    'still treats %s as an abbreviation',
    (abbreviation) => {
      const text = `We spoke at length with ${abbreviation} Smith about the long study over the whole winter and spring.${tail}`;
      expect(splitSpeechOpener(text).opener.endsWith(abbreviation)).toBe(false);
    }
  );

  it('does not make a tiny opener out of a short first sentence', () => {
    const text =
      'Yes. The answer is that it works fine in practice for all of the users. We asked many more people after that and every single one agreed.';
    const { opener, rest } = splitSpeechOpener(text);
    expect(opener).toBe(
      'Yes. The answer is that it works fine in practice for all of the users.'
    );
    expect(opener.length).toBeGreaterThanOrEqual(OPENER_MIN_CHARACTERS);
    expect(rest.startsWith('We asked')).toBe(true);
  });

  it('keeps a short text that is only a short sentence whole', () => {
    expect(splitSpeechOpener('Yes. Sure.')).toEqual({
      opener: 'Yes. Sure.',
      rest: '',
    });
  });
});

describe('splitSpeechOpener reassembly', () => {
  const mulberry32 = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const POOL = [
    'The',
    'answer',
    'Dr.',
    'Smith',
    'ok.',
    'No.',
    'tel.',
    '3.5',
    '25',
    'meters',
    'e.g.',
    'Dzień',
    'dobry,',
    'Das',
    'ist…',
    'Word?',
    'Yes!',
    '"Quoted."',
    '(paren)',
    'a',
    'I',
    'x.y',
    'końca.',
    'Mai',
    '3.',
    'semi;',
    'colon:',
    '\n',
    '  ',
  ];

  const randomText = (random: () => number) => {
    const count = 1 + Math.floor(random() * 60);
    return Array.from(
      { length: count },
      () => POOL[Math.floor(random() * POOL.length)]
    ).join(' ');
  };

  it('loses and repeats no word across 500 seeded random texts', () => {
    const random = mulberry32(20240607);
    for (let run = 0; run < 500; run += 1) {
      const text = randomText(random);
      expect(reassembled(text)).toBe(words(text));
    }
  });

  it('keeps every opener within the cap unless it has no space to cut at', () => {
    const random = mulberry32(7);
    for (let run = 0; run < 200; run += 1) {
      const { opener } = splitSpeechOpener(randomText(random));
      expect(opener.length).toBeLessThanOrEqual(OPENER_MAX_CHARACTERS);
    }
  });
});
