import {
  mapOutsideThink,
  unclosedThinkAsAnswer,
  withTemplateThinkOpener,
  createStrayThinkCloseFilter,
  cutAtStrayThinkClose,
  hasUnclosedThink,
  createThinkingOffFilter,
  cutThinkingOffAnswer,
} from '../utils/thinking';
import restartedAnswers from './fixtures/lfm3AnswersRestartedAfterStrayClose.json';

describe('mapOutsideThink', () => {
  const upper = (segment: string) => segment.toUpperCase();

  it('transforms the visible text and leaves the think block untouched', () => {
    expect(mapOutsideThink('a<think>keep me</think>b', upper)).toBe(
      'A<think>keep me</think>B'
    );
  });

  it('keeps an unterminated think block verbatim', () => {
    expect(mapOutsideThink('a<think>still going', upper)).toBe(
      'A<think>still going'
    );
  });

  it('treats a bare closing marker as the end of an opening block', () => {
    expect(mapOutsideThink('thoughts</think>answer', upper)).toBe(
      '<think>thoughts</think>ANSWER'
    );
  });

  it('is the identity for text without markers', () => {
    expect(mapOutsideThink('plain', (segment) => segment)).toBe('plain');
  });
});

describe('a think block the model opened and never closed, with thinking off', () => {
  const answer =
    '**Photosynthesis**\n\nPlants turn light into chemical energy.';

  it('becomes the answer', () => {
    expect(unclosedThinkAsAnswer(`<think>\n\n${answer}`)).toBe(answer);
  });

  it('leaves a closed think block and its answer alone', () => {
    const closed = `<think>\n\n</think>\n\n${answer}`;
    expect(unclosedThinkAsAnswer(closed)).toBe(closed);
  });

  it('leaves an answer without a think block alone', () => {
    expect(unclosedThinkAsAnswer(answer)).toBe(answer);
  });
});

describe('withTemplateThinkOpener', () => {
  it('opens the block the chat template already opened in the prompt', () => {
    expect(withTemplateThinkOpener('\nreasoning</think>answer')).toBe(
      '<think>\nreasoning</think>answer'
    );
  });

  it('leaves text that opens its own block alone', () => {
    expect(withTemplateThinkOpener('<think>x</think>y')).toBe(
      '<think>x</think>y'
    );
  });
});

const pushAll = (
  filter: ReturnType<typeof createStrayThinkCloseFilter>,
  chunks: string[]
): string[] => chunks.map((chunk) => filter.push(chunk));

describe('a close tag no open tag precedes, with thinking off', () => {
  it('ends the answer there when the text after it says the same again', () => {
    expect(
      cutAtStrayThinkClose(
        'The capital of Australia is Canberra.</think>Canberra is the capital of Australia.'
      )
    ).toEqual({
      text: 'The capital of Australia is Canberra.',
      answerEnded: true,
    });
  });

  it('ends the answer there when the text after it is a shorter repeat', () => {
    expect(
      cutAtStrayThinkClose(
        'The capital of Australia is Canberra.</think>The capital is Canberra.'
      ).answerEnded
    ).toBe(true);
  });

  it('keeps both parts when the text after it adds facts about the same subject', () => {
    expect(
      cutAtStrayThinkClose(
        'The Eiffel Tower is in Paris.</think>The Eiffel Tower stands on the Champ de Mars in Paris and was built for the 1889 World Fair by Gustave Eiffel.'
      ).answerEnded
    ).toBe(false);
  });

  it('keeps both parts when the text after it explains a one-line answer at length', () => {
    expect(
      cutAtStrayThinkClose(
        'Python lists are mutable.</think>Lists in Python are mutable, which means you can append, remove and change items after creating them.'
      ).answerEnded
    ).toBe(false);
  });

  it('keeps both parts when the text before it was reasoning, not the answer', () => {
    expect(
      cutAtStrayThinkClose(
        'Okay, the user wants to know the capital of Australia. I should answer briefly.</think>The capital of Australia is Canberra.'
      )
    ).toEqual({
      text: 'Okay, the user wants to know the capital of Australia. I should answer briefly.The capital of Australia is Canberra.',
      answerEnded: false,
    });
  });

  it('keeps both parts when the text after it goes on to something new', () => {
    expect(
      cutAtStrayThinkClose(
        'Paris.</think>The capital of France is known for its museums, cafés, fashion houses and the Eiffel Tower.'
      )
    ).toEqual({
      text: 'Paris.The capital of France is known for its museums, cafés, fashion houses and the Eiffel Tower.',
      answerEnded: false,
    });
  });

  it('is only dropped when it falls inside a sentence', () => {
    expect(
      cutAtStrayThinkClose('Liście zmieniają kolor</think> jesienią.')
    ).toEqual({
      text: 'Liście zmieniają kolor jesienią.',
      answerEnded: false,
    });
  });

  it('is only dropped when nothing was said before it', () => {
    expect(cutAtStrayThinkClose(' \n</think>Canberra.')).toEqual({
      text: ' \nCanberra.',
      answerEnded: false,
    });
  });

  it('ends the answer at a second close tag after a closed block and a full sentence', () => {
    expect(
      cutAtStrayThinkClose(
        '<think>a</think>Bonn was the capital.</think>The capital was Bonn.'
      )
    ).toEqual({
      text: '<think>a</think>Bonn was the capital.',
      answerEnded: true,
    });
  });

  it('counts a sentence closed inside quotes as finished', () => {
    expect(
      cutAtStrayThinkClose(
        'The capital is "Canberra."</think>The capital is Canberra.'
      )
    ).toEqual({ text: 'The capital is "Canberra."', answerEnded: true });
  });

  it.each([
    ['a danda', 'भारत की राजधानी नई दिल्ली है।'],
    ['a double danda', 'भारत की राजधानी नई दिल्ली है॥'],
    ['an Urdu full stop', 'پاکستان کا دارالحکومت اسلام آباد ہے۔'],
    ['an Urdu question mark', 'کیا پاکستان کا دارالحکومت اسلام آباد ہے؟'],
  ])('counts a sentence ended with %s as finished', (_mark, sentence) => {
    expect(cutAtStrayThinkClose(`${sentence}</think>${sentence}`)).toEqual({
      text: sentence,
      answerEnded: true,
    });
  });

  it.each([
    ['bold', '**Canberra.**'],
    ['italics', '*Canberra.*'],
    ['underscores', '_Canberra._'],
    ['code', '`Canberra.`'],
  ])('counts a sentence in %s as finished', (_style, sentence) => {
    expect(cutAtStrayThinkClose(`${sentence}</think>Canberra.`)).toEqual({
      text: sentence,
      answerEnded: true,
    });
  });
});

describe('a close tag no open tag precedes, while the answer streams', () => {
  it('holds back what follows it until it can tell whether it repeats', () => {
    const filter = createStrayThinkCloseFilter();

    expect(
      pushAll(filter, [
        'The capital of Australia is Canberra.',
        '</think>Canberra is',
        ' the capital of Australia.',
      ])
    ).toEqual(['The capital of Australia is Canberra.', '', '']);
    expect(filter.answerEnded()).toBe(false);
    expect(filter.finish()).toBe('');
    expect(filter.answerEnded()).toBe(true);
  });

  it('ends the answer without waiting for the generation once enough of it repeats', () => {
    const filter = createStrayThinkCloseFilter();
    const head = 'Two major rivers in Europe are the Danube and the Rhine.';

    pushAll(filter, [
      head,
      '</think>Two major rivers in Europe are the Danube River and the Rhine',
    ]);
    expect(filter.answerEnded()).toBe(false);

    filter.push(' River');
    expect(filter.answerEnded()).toBe(true);
    expect(filter.push(', which flow into the sea.')).toBe('');
  });

  it('shows what it held back, without the tag, once it turns out to be new', () => {
    const filter = createStrayThinkCloseFilter();
    const answer =
      'The capital of Australia is Canberra, a planned city in the Australian Capital Territory that was chosen as a compromise between Sydney and Melbourne.';

    const shown = pushAll(filter, [
      'Okay, the user wants the capital of Australia. I should answer briefly.',
      `</think>${answer}`,
    ]);

    expect(shown[1]).toBe(answer);
    expect(filter.answerEnded()).toBe(false);
  });

  it('shows what it held back when the generation ends before it can tell', () => {
    const filter = createStrayThinkCloseFilter();

    pushAll(filter, [
      'Okay, the user greets me. I should greet back.',
      '</think>Hi!',
    ]);

    expect(filter.finish()).toBe('Hi!');
    expect(filter.answerEnded()).toBe(false);
  });

  it('recognises a tag split across chunks', () => {
    const filter = createStrayThinkCloseFilter();

    expect(pushAll(filter, ['Canberra.</th', 'ink>Canberra.'])).toEqual([
      'Canberra.',
      '',
    ]);
    expect(filter.finish()).toBe('');
    expect(filter.answerEnded()).toBe(true);
  });

  it('drops a tag split across chunks inside a sentence', () => {
    const filter = createStrayThinkCloseFilter();

    expect(
      pushAll(filter, ['Liście zmieniają kolor</', 'thi', 'nk> jesienią.'])
    ).toEqual(['Liście zmieniają kolor', '', ' jesienią.']);
  });

  it('shows the start of a tag that never completes once the generation ends', () => {
    const filter = createStrayThinkCloseFilter();

    expect(filter.push('Use a <')).toBe('Use a ');
    expect(filter.finish()).toBe('<');
  });
});

const THINK_CLOSE_TAG = '</think>';

const splitAtStrayClose = (raw: string) => {
  const close = raw.indexOf(THINK_CLOSE_TAG);
  return {
    answer: raw.slice(0, close),
    restart: raw.slice(close + THINK_CLOSE_TAG.length),
  };
};

const wordChunks = (text: string): string[] => text.match(/\S+\s*/g) ?? [];

const longAnswer = splitAtStrayClose(restartedAnswers[0].raw).answer;

describe('a long answer followed by a stray close tag, with thinking off', () => {
  it.each(restartedAnswers.map(({ question, raw }) => [question, raw]))(
    'ends at the tag when LFM 3 answers the %s question a second time after it',
    (_question, raw) => {
      expect(cutThinkingOffAnswer(raw)).toEqual({
        text: splitAtStrayClose(raw).answer,
        answerEnded: true,
      });
    }
  );

  it('streams the first answer and none of the second', () => {
    const { answer, restart } = splitAtStrayClose(restartedAnswers[1].raw);
    const filter = createThinkingOffFilter();

    const shown = pushAll(filter, [
      ...wordChunks(answer),
      THINK_CLOSE_TAG,
      ...wordChunks(restart),
    ]).join('');

    expect(shown + filter.finish()).toBe(answer);
    expect(filter.answerEnded()).toBe(true);
  });

  it('stops the generation once the second answer is a window long, not at its end', () => {
    const { answer, restart } = splitAtStrayClose(restartedAnswers[2].raw);
    const filter = createThinkingOffFilter();
    const restartWords = wordChunks(restart);

    pushAll(filter, [...wordChunks(answer), THINK_CLOSE_TAG]);
    const wordsPushedBeforeEnd = restartWords.findIndex((word) => {
      filter.push(word);
      return filter.answerEnded();
    });

    expect(wordsPushedBeforeEnd).toBeGreaterThan(0);
    expect(wordsPushedBeforeEnd).toBeLessThan(restartWords.length - 1);
  });

  it('keeps a short answer that follows long reasoning', () => {
    const reasoning =
      'We need to answer whether 391 is a prime number. Let us check: 391 is not obviously prime, so we test divisibility by small primes. It is odd, so not 2. The digits sum to 13, so not 3. It does not end in 0 or 5. Seven times 55 is 385, remainder 6. Thirteen times 30 is 390, remainder 1. Seventeen times 23 is 391, so it is composite.';
    const answer = 'No, 391 is not prime. It equals 17 × 23.';

    expect(
      cutThinkingOffAnswer(`${reasoning}${THINK_CLOSE_TAG}${answer}`)
    ).toEqual({ text: `${reasoning}${answer}`, answerEnded: false });
  });

  it('keeps both parts when the text after a long answer is about something else', () => {
    const otherSubject =
      'Bees make honey by gathering nectar from flowers and carrying it back to the hive in a special stomach. Worker bees pass the nectar from mouth to mouth, adding enzymes that split its sugars, then spread it into wax cells and fan it with their wings until most of the water evaporates and the honey thickens.';

    expect(
      cutThinkingOffAnswer(`${longAnswer}${THINK_CLOSE_TAG}${otherSubject}`)
    ).toEqual({ text: `${longAnswer}${otherSubject}`, answerEnded: false });
  });
});

describe('a close tag that closes a block', () => {
  it('is kept with the block it closes', () => {
    expect(cutAtStrayThinkClose('<think>why</think>answer')).toEqual({
      text: '<think>why</think>answer',
      answerEnded: false,
    });
  });

  it('is kept when the block was opened in an earlier chunk', () => {
    const filter = createStrayThinkCloseFilter();

    expect(pushAll(filter, ['<think>so', 'me more</think>answer'])).toEqual([
      '<think>so',
      'me more</think>answer',
    ]);
  });

  it('does not count text inside the block as an answer', () => {
    expect(cutAtStrayThinkClose('<think>a</think></think>b')).toEqual({
      text: '<think>a</think>b',
      answerEnded: false,
    });
  });
});

describe('a think block the model writes with thinking off', () => {
  const answer = 'Quantum computers use qubits.';

  it('is dropped with its tags, leaving the answer after it', () => {
    expect(cutThinkingOffAnswer(`<think>plan</think>\n\n${answer}`)).toEqual({
      text: answer,
      answerEnded: false,
    });
  });

  it('keeps what was said before it', () => {
    expect(
      cutThinkingOffAnswer(`Sure.\n<think>plan</think>\n${answer}`).text
    ).toBe(`Sure.\n\n${answer}`);
  });

  it('holds what follows an open tag until the block closes', () => {
    const filter = createThinkingOffFilter();

    expect(
      pushAll(filter, ['<think>', 'plan', ' more', '</think>', answer])
    ).toEqual(['', '', '', '', answer]);
  });

  it('shows what it held as the answer when the block never closes', () => {
    const filter = createThinkingOffFilter();

    expect(pushAll(filter, ['<think>', '\n\n', answer])).toEqual(['', '', '']);
    expect(filter.finish()).toBe(answer);
  });

  it('shows nothing for a block it never closed that only repeats itself', () => {
    expect(
      cutThinkingOffAnswer('<think>cząstek cząstek cząstek cząstek cząstek')
        .text
    ).toBe('');
  });

  it('recognises tags split across chunks', () => {
    const filter = createThinkingOffFilter();

    expect(
      pushAll(filter, ['Sure. <thi', 'nk>pl', 'an</th', 'ink>', answer])
    ).toEqual(['Sure. ', '', '', '', answer]);
  });

  it('shows the start of an open tag that never completes once the generation ends', () => {
    const filter = createThinkingOffFilter();

    expect(filter.push('Use a <thi')).toBe('Use a ');
    expect(filter.finish()).toBe('<thi');
  });

  it('still ends the answer at a stray close tag that repeats it', () => {
    expect(
      cutThinkingOffAnswer(
        '<think>a</think>Bonn was the capital.</think>The capital was Bonn.'
      )
    ).toEqual({ text: 'Bonn was the capital.', answerEnded: true });
  });

  it('still drops a stray close tag inside a sentence', () => {
    expect(
      cutThinkingOffAnswer('Liście zmieniają kolor</think> jesienią.').text
    ).toBe('Liście zmieniają kolor jesienią.');
  });
});

describe('hasUnclosedThink', () => {
  it('is true only while an open tag has no close', () => {
    expect(hasUnclosedThink('<think>so far')).toBe(true);
    expect(hasUnclosedThink('<think>done</think>answer')).toBe(false);
    expect(hasUnclosedThink('plain')).toBe(false);
  });
});
