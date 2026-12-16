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
import shortSecondAnswers from './fixtures/lfm3ShortSecondAnswersAfterStrayClose.json';
import reasoningBeforeStrayClose from './fixtures/lfm3ReasoningBeforeStrayClose.json';
import reasoningThenUnrelatedAnswer from './fixtures/lfm3ReasoningThenUnrelatedAnswer.json';
import toolCallsAfterStrayClose from './fixtures/lfm3ToolCallAfterStrayClose.json';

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

  it('keeps only the answer when the text before it was reasoning about the same question', () => {
    expect(
      cutAtStrayThinkClose(
        'Okay, the user wants to know the capital of Australia. I should answer briefly.</think>The capital of Australia is Canberra.'
      )
    ).toEqual({
      text: 'The capital of Australia is Canberra.',
      answerEnded: false,
    });
  });

  it('keeps only the text after it when that text goes on to something new', () => {
    expect(
      cutAtStrayThinkClose(
        'Paris.</think>The capital of France is known for its museums, cafés, fashion houses and the Eiffel Tower.'
      )
    ).toEqual({
      text: 'The capital of France is known for its museums, cafés, fashion houses and the Eiffel Tower.',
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
      'Canberra, a planned city chosen as a compromise between Sydney and Melbourne, has been the seat of government since 1913.';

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

  it('keeps only the short answer that follows long reasoning', () => {
    const reasoning =
      'We need to answer whether 391 is a prime number. Let us check: 391 is not obviously prime, so we test divisibility by small primes. It is odd, so not 2. The digits sum to 13, so not 3. It does not end in 0 or 5. Seven times 55 is 385, remainder 6. Thirteen times 30 is 390, remainder 1. Seventeen times 23 is 391, so it is composite.';
    const answer = 'No, 391 is not prime. It equals 17 × 23.';

    expect(
      cutThinkingOffAnswer(`${reasoning}${THINK_CLOSE_TAG}${answer}`)
    ).toEqual({ text: answer, answerEnded: false });
  });

  it('keeps only the text after a long answer when it is about something else', () => {
    const otherSubject =
      'Bees make honey by gathering nectar from flowers and carrying it back to the hive in a special stomach. Worker bees pass the nectar from mouth to mouth, adding enzymes that split its sugars, then spread it into wax cells and fan it with their wings until most of the water evaporates and the honey thickens.';

    expect(
      cutThinkingOffAnswer(`${longAnswer}${THINK_CLOSE_TAG}${otherSubject}`)
    ).toEqual({ text: otherSubject, answerEnded: false });
  });
});

describe('a second answer shorter than the window after a stray close tag, with thinking off', () => {
  it.each(shortSecondAnswers.map(({ question, raw }) => [question, raw]))(
    'keeps only the first answer when LFM 3 answers the %s prompt again',
    (_question, raw) => {
      expect(cutThinkingOffAnswer(raw)).toEqual({
        text: splitAtStrayClose(raw).answer,
        answerEnded: true,
      });
    }
  );

  it('keeps only the first answer when the rain answer restarts after the tag (synthetic, after a Galaxy S26 Ultra report)', () => {
    const answer =
      'Rain forms when the sun heats water in oceans, lakes and rivers, turning it into water vapour that rises into the atmosphere. As the warm, moist air climbs, it cools, and the vapour condenses on tiny particles of dust or salt to form cloud droplets. Inside the cloud these droplets collide and merge, growing larger and heavier. When they become too heavy for the rising air to hold them up, they fall to the ground as rain, completing the cycle of evaporation, condensation and precipitation.';
    const restart =
      'Rain forms when water evaporates, rises as vapour and cools in the sky. The vapour condenses into droplets around dust, forming clouds. The droplets join together until they are heavy enough to fall back to Earth as rain.';

    expect(
      cutThinkingOffAnswer(`${answer}${THINK_CLOSE_TAG}${restart}`)
    ).toEqual({ text: answer, answerEnded: true });
  });

  it('streams the first answer and holds the second back until the generation ends', () => {
    const { answer, restart } = splitAtStrayClose(shortSecondAnswers[0].raw);
    const filter = createThinkingOffFilter();

    const shown = pushAll(filter, [
      ...wordChunks(answer),
      THINK_CLOSE_TAG,
      ...wordChunks(restart),
    ]).join('');

    expect(shown).toBe(answer);
    expect(filter.finish()).toBe('');
    expect(filter.answerEnded()).toBe(true);
  });
});

describe('an answer followed by reasoning before a stray close tag, with thinking off', () => {
  const listThenReasoning = `Jutro (poniedziałek, 12 grudnia 2026) w kalendarzu masz:

- 09:00–09:15: Standup
- 14:00–14:45: Dentysta (Clinika Uśmiechu)

Therefore answer in Polish. I already have them. The user asked: "Co mam jutro w kalendarzu?" So I list them.

Let's craft nicely.`;
  const answer = `Jutro, 12 grudnia 2026, w Twoim kalendarzu masz:

- **09:00 – 09:15**: Standup
- **14:00 – 14:45**: Dentysta (Smile Clinic)`;

  it('shows the answer after the tag and lets it finish when the text before it turns into reasoning (Galaxy S26 Ultra, Polish calendar question)', () => {
    expect(
      cutThinkingOffAnswer(`${listThenReasoning}${THINK_CLOSE_TAG}${answer}`)
    ).toEqual({ text: answer, answerEnded: false });
  });
});

describe('reasoning before a stray close tag, with thinking off', () => {
  const [{ raw: reasoningThenAnswer }] = reasoningBeforeStrayClose;
  const { answer: reasoning, restart: answer } =
    splitAtStrayClose(reasoningThenAnswer);

  it('keeps only the answer that follows it (LFM 3 reasoning captured with thinking on)', () => {
    expect(cutThinkingOffAnswer(reasoningThenAnswer)).toEqual({
      text: answer,
      answerEnded: false,
    });
  });

  it('lets the answer after it finish generating', () => {
    const filter = createThinkingOffFilter();

    const shown = pushAll(filter, [
      ...wordChunks(reasoning),
      THINK_CLOSE_TAG,
      ...wordChunks(answer),
    ]).join('');

    expect(shown + filter.finish()).toBe(`${reasoning}${answer}`);
    expect(filter.answerEnded()).toBe(false);
  });
});

describe('reasoning before a stray close tag and an answer in other words, with thinking off', () => {
  it.each(
    reasoningThenUnrelatedAnswer.map(({ question, raw }) => [question, raw])
  )('keeps only the answer after the tag for the %s turn', (_question, raw) => {
    expect(cutThinkingOffAnswer(raw)).toEqual({
      text: splitAtStrayClose(raw).restart,
      answerEnded: false,
    });
  });
});

describe('a tool call after a stray close tag, with thinking off', () => {
  it.each(toolCallsAfterStrayClose.map(({ question, raw }) => [question, raw]))(
    'keeps the whole call for the %s turn when the text before the tag announces it',
    (_question, raw) => {
      const { restart: call } = splitAtStrayClose(raw);
      const cut = cutThinkingOffAnswer(raw);

      expect(cut.text.endsWith(call)).toBe(true);
      expect(cut.answerEnded).toBe(false);
    }
  );

  it.each(toolCallsAfterStrayClose.map(({ question, raw }) => [question, raw]))(
    'lets the call finish generating for the %s turn',
    (_question, raw) => {
      const { answer: head, restart: call } = splitAtStrayClose(raw);
      const filter = createThinkingOffFilter();

      const shown = pushAll(filter, [
        ...wordChunks(head),
        THINK_CLOSE_TAG,
        ...wordChunks(call),
      ]).join('');

      expect((shown + filter.finish()).endsWith(call)).toBe(true);
      expect(filter.answerEnded()).toBe(false);
    }
  );
});

describe('a stray close tag between two sentences of one answer, with thinking off', () => {
  const tagBefore = (text: string, sentence: string): string => {
    const at = text.indexOf(sentence);
    return `${text.slice(0, at)}${THINK_CLOSE_TAG}${text.slice(at)}`;
  };

  it('keeps only the second half of a comparison when the tag is placed before it (synthetic placement)', () => {
    const comparison =
      'Cats and dogs are both popular pets, but they differ in temperament and care needs. Cats are typically more independent, require less exercise, and are lower maintenance—ideal for busy individuals who want a quieter companion. They’re also less likely to need walks daily and are often better for first-time pet owners. Dogs, on the other hand, need daily exercise, regular walks, and more attention, making them better for active households. However, they tend to be more energetic, may bark, and require more training and space. Cats are generally quieter and don’t need as much attention, while dogs often enjoy interactive play. In short, cats are lower-energy and easier to house alone, whereas dogs thrive on social interaction and outdoor activity.';

    const secondHalf = comparison.slice(
      comparison.indexOf('Dogs, on the other hand')
    );

    expect(
      cutThinkingOffAnswer(tagBefore(comparison, 'Dogs, on the other hand'))
    ).toEqual({ text: secondHalf, answerEnded: false });
  });

  it('keeps a long list whole when the tag falls between two items (synthetic)', () => {
    const list = [
      '1. Go to bed and get up at the same time every day, even at weekends.',
      '2. Keep your bedroom dark, quiet and cool while you sleep.',
      '3. Put your phone away an hour before bed.',
      '4. Avoid coffee and tea in the afternoon and evening.',
      '5. Get daylight in the morning to help your body clock.',
      '6. Exercise during the day, but not in the hour before bed.',
      '7. Avoid heavy meals and alcohol in the evening.',
      '8. Use your bed only for sleep.',
      '9. Keep naps short and early in the day.',
      '10. Wind down before bed with a book or a warm bath.',
      '11. If you cannot sleep, get up and go back to bed when you feel sleepy.',
      '12. Keep the same bedtime routine every night so your body knows it is time to sleep.',
    ].join('\n');

    expect(cutThinkingOffAnswer(tagBefore(list, '7. Avoid heavy'))).toEqual({
      text: list,
      answerEnded: false,
    });
  });

  it('keeps a one-sentence follow-up whole when the tag ends it', () => {
    const followUp =
      'Cats are typically independent, low-energy, and low-maintenance companions, while dogs require daily exercise, social interaction, and more hands-on care.';

    expect(cutThinkingOffAnswer(`${followUp}${THINK_CLOSE_TAG}`)).toEqual({
      text: followUp,
      answerEnded: false,
    });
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
