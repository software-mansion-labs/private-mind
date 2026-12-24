import { PRE_CLEAN_MAX_CHARACTERS } from '../constants/read-aloud';
import { cleanForSpeech, cutAtSentence } from '../utils/read-aloud/speechText';

describe('cleanForSpeech', () => {
  it('returns nothing for empty input', () => {
    expect(cleanForSpeech('')).toBe('');
  });

  it('removes bold, italic and strikethrough markers but keeps the words', () => {
    expect(cleanForSpeech('This is **very** _important_ and ~~wrong~~.')).toBe(
      'This is very important and wrong.'
    );
  });

  it('keeps underscores inside identifiers', () => {
    expect(cleanForSpeech('Call my_var_name now.')).toBe(
      'Call my_var_name now.'
    );
  });

  it('reads typographic hyphens as plain ones, which the voice model knows', () => {
    expect(
      cleanForSpeech('A low\u2011temperature, sub\u2010freezing room.')
    ).toBe('A low-temperature, sub-freezing room.');
  });

  it('keeps arithmetic asterisks', () => {
    expect(cleanForSpeech('2 * 3 * 4 is 24.')).toBe('2 * 3 * 4 is 24.');
  });

  it('turns headings and list items into sentences', () => {
    const markdown = '# Plan\n\n- first step\n- second step\n1. third step';
    expect(cleanForSpeech(markdown)).toBe(
      'Plan. first step. second step. third step.'
    );
  });

  it('drops fenced code blocks entirely', () => {
    const markdown = 'Run this:\n```ts\nconst a = 1;\n```\nThen relax.';
    expect(cleanForSpeech(markdown)).toBe('Run this: Then relax.');
  });

  it('drops a code block that was never closed', () => {
    expect(cleanForSpeech('Before.\n```\nconst a = 1;')).toBe('Before.');
  });

  it('keeps the words of inline code without the backticks', () => {
    expect(cleanForSpeech('Use `useState` here.')).toBe('Use useState here.');
  });

  it('drops tables', () => {
    const markdown = 'Results:\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nDone.';
    expect(cleanForSpeech(markdown)).toBe('Results: Done.');
  });

  it('keeps link text and drops the address', () => {
    expect(cleanForSpeech('See [the docs](https://example.com/a) today.')).toBe(
      'See the docs today.'
    );
  });

  it('drops images and bare addresses', () => {
    expect(
      cleanForSpeech('Look ![chart](a.png) at https://example.com/x?y=1 now.')
    ).toBe('Look at now.');
  });

  it('drops citation badges', () => {
    expect(cleanForSpeech('The sky is blue [1]. Water is wet [2][3].')).toBe(
      'The sky is blue. Water is wet.'
    );
  });

  it('drops emoji including joined and flag sequences', () => {
    expect(
      cleanForSpeech('Great job \u{1F44D}\u{1F3FD} \u{1F1F5}\u{1F1F1} done ✨.')
    ).toBe('Great job done.');
  });

  it('drops thinking sections, closed or not', () => {
    expect(cleanForSpeech('<think>secret plan</think>The answer is 4.')).toBe(
      'The answer is 4.'
    );
    expect(cleanForSpeech('Answer.<think>still thinking')).toBe('Answer.');
  });

  it('drops blockquote markers and horizontal rules', () => {
    expect(cleanForSpeech('> quoted line\n\n---\n\nAfter.')).toBe(
      'quoted line. After.'
    );
  });

  it('strips html tags', () => {
    expect(cleanForSpeech('a<br>b <b>bold</b>')).toBe('ab bold.');
  });

  it('leaves non-latin text alone', () => {
    expect(cleanForSpeech('**Cześć** świecie, jak się masz?')).toBe(
      'Cześć świecie, jak się masz?'
    );
  });

  it('returns nothing when only code is left', () => {
    expect(cleanForSpeech('```\nonly code\n```')).toBe('');
  });

  it('keeps prose that merely looks like a link definition', () => {
    expect(cleanForSpeech('[Note]: Remember to save your work.')).toBe(
      '[Note]: Remember to save your work.'
    );
  });

  it('still drops real link definitions', () => {
    const markdown = [
      'Read on.',
      '[a]: https://example.com/a "Title"',
      '[b]: www.example.com',
      '[c]: <https://example.com/c>',
      '[d]: ./docs/readme.md',
      '[e]: /about',
      '[f]: readme.md',
      'Done.',
    ].join('\n');
    expect(cleanForSpeech(markdown)).toBe('Read on. Done.');
  });

  it('keeps indexes inside code spans and identifiers', () => {
    expect(cleanForSpeech('Read `arr[0]` and x[10] and y[2] now.')).toBe(
      'Read arr[0] and x[10] and y[2] now.'
    );
  });

  it('still drops citation markers that stand alone', () => {
    expect(cleanForSpeech('Water is wet [1]. Fire is hot [12].')).toBe(
      'Water is wet. Fire is hot.'
    );
  });

  it('drops footnote, source and citation leftovers', () => {
    expect(
      cleanForSpeech(
        'One[^1] fact (Source 2) and [Source 3] and 【4†source】 here.\n\n[^1]: The footnote text.'
      )
    ).toBe('One fact and and here.');
  });

  it('keeps generics and angle brackets outside code', () => {
    expect(cleanForSpeech('Use List<String> and Map<K, V>')).toBe(
      'Use List<String> and Map<K, V>.'
    );
  });

  it('still strips real html tags and comments', () => {
    expect(cleanForSpeech('a<br/>b <span class="x">c</span><!-- hi -->')).toBe(
      'ab c.'
    );
  });

  it('does not pull a word-leading dot onto the previous line', () => {
    expect(cleanForSpeech('Uses\n.NET framework')).toBe(
      'Uses. .NET framework.'
    );
  });

  it('never doubles a period at a line join', () => {
    expect(cleanForSpeech('First.\n. Second')).not.toContain('..');
  });

  it('still tightens a space before punctuation', () => {
    expect(cleanForSpeech('Yes , really ! Ok .')).toBe('Yes, really! Ok.');
  });

  it('removes bold markers glued to the next word', () => {
    expect(cleanForSpeech('**bold**text here.')).toBe('boldtext here.');
  });

  it('speaks inline math without its delimiters', () => {
    expect(cleanForSpeech('Pythagoras: $x^2+y^2=z^2$ holds.')).toBe(
      'Pythagoras: x^2+y^2=z^2 holds.'
    );
  });

  it('speaks latex commands without backslashes and braces', () => {
    expect(cleanForSpeech('Half is \\frac{1}{2} of it.')).toBe(
      'Half is 1 2 of it.'
    );
  });

  it('drops display math blocks entirely', () => {
    expect(cleanForSpeech('Before.\n\n$$\\sum_{i=1}^{n} i$$\n\nAfter.')).toBe(
      'Before. After.'
    );
  });

  it('leaves prices alone', () => {
    expect(cleanForSpeech('It costs $5, or $10 for two.')).toBe(
      'It costs $5, or $10 for two.'
    );
    expect(cleanForSpeech('Between $5-$10 only.')).toBe('Between $5-$10 only.');
  });

  it('leaves windows paths alone', () => {
    expect(cleanForSpeech('Open C:\\Users\\me now.')).toBe(
      'Open C:\\Users\\me now.'
    );
  });

  it('keeps markup characters that live inside code spans', () => {
    expect(cleanForSpeech('Call `a**b**c` and `$x$` now.')).toBe(
      'Call a**b**c and $x$ now.'
    );
  });

  it('caps long answers at a sentence boundary', () => {
    const sentence = 'This is a sentence. ';
    const spoken = cleanForSpeech(sentence.repeat(50), 100);
    expect(spoken.length).toBeLessThanOrEqual(100);
    expect(spoken.endsWith('sentence.')).toBe(true);
  });
});

describe('cleanForSpeech on a very long input', () => {
  const sentence = 'The quick brown fox jumps over the lazy dog. ';
  const huge = sentence.repeat(
    Math.ceil((PRE_CLEAN_MAX_CHARACTERS * 3) / sentence.length)
  );

  it('hands the cleaning no more than the pre-clean limit, whatever the spoken limit', () => {
    const spoken = cleanForSpeech(huge, huge.length);
    const closingPeriod = 1;
    expect(spoken.length).toBeLessThanOrEqual(
      PRE_CLEAN_MAX_CHARACTERS + closingPeriod
    );
    expect(huge.startsWith(spoken.slice(0, -closingPeriod))).toBe(true);
    expect(spoken.length).toBeGreaterThan(PRE_CLEAN_MAX_CHARACTERS - 100);
  });

  it('cleans markdown before the limit as usual', () => {
    const text = `**Bold** start. ${huge}`;
    expect(cleanForSpeech(text).startsWith('Bold start. The quick')).toBe(true);
  });

  it('never cuts a word in half at the pre-clean limit', () => {
    const words = 'abcdefghij '.repeat(PRE_CLEAN_MAX_CHARACTERS);
    expect(cleanForSpeech(words, PRE_CLEAN_MAX_CHARACTERS * 2)).toMatch(
      /^(abcdefghij )*abcdefghij\.$/
    );
  });
});

describe('cutAtSentence', () => {
  it('leaves short text untouched', () => {
    expect(cutAtSentence('Short one.', 50)).toBe('Short one.');
  });

  it('falls back to a hard cut without any sentence end', () => {
    expect(cutAtSentence('abcdefghij', 4)).toBe('abcd');
  });

  it('falls back to the last word when there is no sentence end', () => {
    expect(cutAtSentence('one two three four five', 14)).toBe('one two three');
  });

  it('does not cut right after an abbreviation', () => {
    const text =
      'A sentence ends here. We spoke with Dr. Smith about it for hours.';
    expect(cutAtSentence(text, 40)).toBe('A sentence ends here.');
  });

  it('does not cut inside a decimal number', () => {
    const text = 'First one ends. The value is 3.5 percent today.';
    expect(cutAtSentence(text, 31)).toBe('First one ends.');
  });

  it('does not split a surrogate pair when it must cut hard', () => {
    const cut = cutAtSentence('abcd\u{1D400}efgh', 5);
    expect(cut).toBe('abcd');
    expect(cut).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });

  it('cuts after a sentence end that fits exactly', () => {
    expect(cutAtSentence('Done here. Next one follows.', 10)).toBe(
      'Done here.'
    );
  });

  it('keeps an answer that follows thinking longer than the pre-clean limit', () => {
    const thinking = `<think>${'Checking the sources about Canada once more. '.repeat(200)}</think>`;
    expect(
      cleanForSpeech(`${thinking}\n\nMark Carney is the Prime Minister.`)
    ).toBe('Mark Carney is the Prime Minister.');
  });
});
