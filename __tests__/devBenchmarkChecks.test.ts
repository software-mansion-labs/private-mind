import {
  checkAnswered,
  checkBlankLine,
  checkContent,
  checkCount,
  checkCutOff,
  checkExpectedFact,
  checkForeignScript,
  checkGuardRetries,
  checkInstructionEcho,
  checkLanguage,
  checkListLength,
  checkLoop,
  checkLoopGuardCut,
  checkQuestionEcho,
  checkSpecialTokens,
  checkSpeed,
  checkTable,
  checkTopicCarryover,
  checkThinkingLeak,
  checkTurnTime,
  countListItems,
  countsCleanlyTo,
  hasMarkdownTable,
  loopIn,
  isCannedAnswer,
  loopGuardCutAnswer,
  mostRepeatedUnit,
  primaryFinding,
  runTurnChecks,
  secondaryFailures,
  specialTokensIn,
  verdictAfterRetry,
  verdictOf,
  worstVerdict,
} from '../utils/devBenchmark/checks';
import {
  BASE_CHAT_SCENARIO,
  WEB_TOPIC_SWITCH_SCENARIO,
} from '../utils/devBenchmark/scenarios';
import { NO_ANSWER_FALLBACK } from '../constants/no-answer-fallback';
import { OPENING_WELCOMES } from '../constants/opening-greetings';
import type {
  CheckFinding,
  TurnObservation,
} from '../utils/devBenchmark/types';

const ENGLISH_ANSWER =
  'Leaves change colour because the tree stops making chlorophyll. ' +
  'The green fades and the yellow and orange pigments show through.';

const observation = (
  overrides: Partial<TurnObservation> = {}
): TurnObservation => ({
  turn: {
    id: 'test.turn',
    prompt: 'Why do leaves change colour in autumn?',
    language: 'en',
  },
  turnTimeoutMs: 180_000,
  raw: ENGLISH_ANSWER,
  tidied: ENGLISH_ANSWER,
  final: ENGLISH_ANSWER,
  retries: [],
  generationError: null,
  timings: { ttftMs: 400, tokPerS: 18, turnMs: 9_000 },
  ...overrides,
});

const answering = (final: string, overrides: Partial<TurnObservation> = {}) =>
  observation({ raw: final, tidied: final, final, ...overrides });

describe('a clean English answer', () => {
  it('passes every check', () => {
    expect(runTurnChecks(observation())).toEqual([]);
  });
});

describe('checkAnswered', () => {
  it('fails a turn that ended in a generation error', () => {
    expect(
      checkAnswered(observation({ generationError: 'empty response' }))
    ).toMatchObject({ check: 'no-answer', severity: 'fail' });
  });

  it('fails a turn with nothing visible outside the thinking block', () => {
    expect(checkAnswered(answering('<think>pondering</think>'))).toMatchObject({
      check: 'no-answer',
      actual: 'nothing visible',
    });
  });

  it('accepts a turn with a visible answer', () => {
    expect(checkAnswered(observation())).toBeNull();
  });
});

describe('checkTurnTime', () => {
  it('fails a turn that ran past its limit', () => {
    expect(
      checkTurnTime(
        observation({ timings: { ttftMs: 1, tokPerS: 10, turnMs: 181_000 } })
      )
    ).toMatchObject({ check: 'turn-timeout', actual: '181 s' });
  });

  it('accepts a turn inside its limit', () => {
    expect(checkTurnTime(observation())).toBeNull();
  });
});

const EMPTY_THINK = '<think>\n\n</think>\n\n';

const polishLoop = (() => {
  const opening =
    `${EMPTY_THINK}A dlaczego?  \n` +
    'A dlaczego? (Odpowiedź w polskim: **A dlaczego?**)\n\nPonieważ:  \n';
  return {
    prompt: 'a dlaczego?',
    raw: `${opening}${'A dlaczego?  \nPonieważ:  \n'.repeat(40)}A dlaczego?`,
    tidied: `${opening}A dlaczego?`,
  };
})();

const hindiListLoop = (() => {
  const breathe = 'रात के बाद अच्छा सांस लेना';
  const distance = 'रात के बाद बिना दूरी लेना';
  const items = [breathe, distance, distance, breathe, distance, distance];
  const list = [...items, distance].map((item, i) => `${i + 1}. ${item}`);
  return {
    prompt:
      'अच्छी नींद के लिए 7 सुझावों की सूची बनाइए। हर बिंदु के लिए एक शीर्षक लिखिए।',
    raw: `${EMPTY_THINK}${list.join('  \n')}`,
    tidied: `${EMPTY_THINK}${list.slice(0, 2).join('  \n')}`,
  };
})();

const urduPhraseLoop = (() => {
  const opening =
    `${EMPTY_THINK}زمین سورج کے گرد کیوں گھومتی ہے؟\n` +
    'زمین ہر چہار گھنٹے چل کر گھوم رہی ہے۔ ';
  return {
    prompt: 'زمین سورج کے گرد کیوں گھومتی ہے؟',
    raw: `${opening}${'ہر چہار گھنٹے کے بعد '.repeat(30)}ہر چہار گھنٹے ک`,
    tidied: `${opening}ہر چہار گھنٹے کے بعد`,
  };
})();

const guardCut = ({
  prompt,
  raw,
  tidied,
}: {
  prompt: string;
  raw: string;
  tidied: string;
}) =>
  observation({
    turn: { id: 'test.turn', prompt, language: 'xx' },
    raw,
    tidied,
    final: tidied,
  });

describe('checkLoopGuardCut', () => {
  it('fails when the loop guard shortened an answer that had no loop', () => {
    expect(
      checkLoopGuardCut(observation({ tidied: 'Leaves change colour.' }))
    ).toMatchObject({ check: 'loop-guard-cut', severity: 'fail' });
  });

  it.each([
    ['the Polish question repeated', polishLoop],
    ['the Hindi list items repeated', hindiListLoop],
    ['the Urdu phrase repeated in one line', urduPhraseLoop],
  ])('stays quiet when the cut raw answer is a loop: %s', (_, sample) => {
    expect(checkLoopGuardCut(guardCut(sample))).toBeNull();
  });

  it('stays quiet when the guard cut an echo that came back twice in a row', () => {
    const echo = 'बनाइए। (Answer in Hindi.)';
    expect(
      checkLoopGuardCut(
        guardCut({
          prompt: 'अच्छी नींद के लिए सुझाव दीजिए',
          raw: `अच्छी नींद के लिए सुझाव।\n\n${echo}\n\n${echo}`,
          tidied: `अच्छी नींद के लिए सुझाव।\n\n${echo}`,
        })
      )
    ).toBeNull();
  });

  it('stays quiet when the guard cut a two-copy sentence', () => {
    const sentence = 'To pytanie pozwala na zrozumienie procesu zmian.';
    expect(
      checkLoopGuardCut(
        guardCut({
          prompt: 'dlaczego',
          raw: `${sentence} ${sentence}`,
          tidied: sentence,
        })
      )
    ).toBeNull();
  });

  it('stays quiet when the guard cut one short word repeated four times', () => {
    expect(
      checkLoopGuardCut(
        guardCut({
          prompt: 'x',
          raw: 'जिससे पलन पडल पडल पडल पडल होता',
          tidied: 'जिससे पलन पडल',
        })
      )
    ).toBeNull();
  });

  it('still fails a cut when nothing in the raw answer repeats', () => {
    expect(
      checkLoopGuardCut(
        guardCut({
          prompt: 'x',
          raw: 'First distinct sentence here. Second one differs.',
          tidied: 'First distinct sentence here.',
        })
      )
    ).toMatchObject({ check: 'loop-guard-cut' });
  });

  it('does not count text normalisation as a cut', () => {
    const raw = 'Ｗater boils at 100 degrees.';
    expect(loopGuardCutAnswer(raw, 'Water boils at 100 degrees.')).toBe(false);
  });

  it('ignores a turn that produced nothing', () => {
    expect(loopGuardCutAnswer('', '')).toBe(false);
  });

  it('leaves the thinking block out of the comparison', () => {
    const raw = '<think>plan</think>Ｗater boils.';
    expect(loopGuardCutAnswer(raw, '<think>plan</think>Water boils.')).toBe(
      false
    );
  });
});

describe('checkLoop', () => {
  const sentence = 'The tree pulls the nutrients back into its branches.';

  it('fails an answer that repeats one sentence three times', () => {
    expect(
      checkLoop(answering(`${sentence} ${sentence}\n${sentence}`))
    ).toMatchObject({ check: 'loop', severity: 'fail' });
  });

  it('shortens a long repeated sentence in the report', () => {
    const long =
      'The tree pulls the nutrients back into its branches before winter, ' +
      'so the leaves lose the green pigment that hid the other colours.';
    const result = checkLoop(answering([long, long, long].join('\n')));
    expect(result?.actual).toMatch(/…" ×3$/);
  });

  it('does not read identical table cells as a loop', () => {
    const cells = '149.6 million km';
    const table =
      '| Feature | Sun | Moon | Earth |\n| --- | --- | --- | --- |\n' +
      `| Distance | ${cells} | ${cells} | ${cells} |`;
    expect(checkLoop(answering(table))).toBeNull();
    expect(loopIn(table)).toBeNull();
  });

  it('still fails a table row repeated line after line', () => {
    const row = '| Characteristics | Sun | Moon | Earth |';
    expect(checkLoop(answering([row, row, row].join('\n')))).toMatchObject({
      check: 'loop',
    });
  });

  it('still fails a phrase cycle that sits in prose next to a table', () => {
    const prose = 'the long road home the long road home the long road home';
    expect(
      checkLoop(answering(`| a | b |\n| --- | --- |\n| 1 | 2 |\n\n${prose}`))
    ).toMatchObject({ check: 'loop' });
  });

  it('accepts a sentence said twice', () => {
    expect(checkLoop(answering(`${sentence}\n${sentence}`))).toBeNull();
  });

  it('ignores short repeated labels such as list subheadings', () => {
    const list = ['1. **Tip:** sleep', '2. **Tip:** read', '3. **Tip:** walk'];
    expect(checkLoop(answering(list.join('\n')))).toBeNull();
  });

  it.each([
    ['the Polish question repeated', polishLoop, /^"a dlaczego ponieważ" ×4\d/],
    [
      'the Hindi list items repeated',
      hindiListLoop,
      /^"रात के बाद बिना दूरी लेना" ×5/,
    ],
    [
      'the Urdu phrase repeated in one line',
      urduPhraseLoop,
      /^"ہر چہار گھنٹے کے بعد" ×\d+/,
    ],
  ])(
    'reports a raw loop the guard cut as the model looping: %s',
    (_, sample, unit) => {
      const result = checkLoop(guardCut(sample));
      expect(result).toMatchObject({ check: 'loop', severity: 'fail' });
      expect(result?.actual).toMatch(unit);
      expect(result?.actual).toMatch(
        /in the raw answer, cut by the loop guard$/
      );
    }
  );

  it('leaves a loop-free answer the guard cut to checkLoopGuardCut', () => {
    const cutClean = observation({ tidied: 'Leaves change colour.' });
    expect(checkLoop(cutClean)).toBeNull();
    expect(runTurnChecks(cutClean).map((item) => item.check)).toContain(
      'loop-guard-cut'
    );
  });

  it('flags a raw loop once, as a loop, across every check', () => {
    const checks = runTurnChecks(guardCut(polishLoop)).map(
      (item) => item.check
    );
    expect(checks).toContain('loop');
    expect(checks).not.toContain('loop-guard-cut');
  });

  it('fails the same short line said three times in a row', () => {
    expect(
      checkLoop(answering('A dlaczego?  \nA dlaczego?  \nA dlaczego?'))
    ).toMatchObject({ check: 'loop', actual: '"a dlaczego" ×3' });
  });

  it('counts list items that differ only by their marker as one line', () => {
    expect(
      mostRepeatedUnit(`1. ${sentence}\n2. ${sentence}\n- ${sentence}`)
    ).toEqual({ unit: expect.any(String), count: 3 });
  });

  it('reports nothing for text without substantial units', () => {
    expect(mostRepeatedUnit('ok')).toBeNull();
  });
});

describe('checkLanguage', () => {
  it('fails an English reply to a Polish follow-up', () => {
    expect(
      checkLanguage(
        answering(ENGLISH_ANSWER, {
          turn: { id: 'test.turn', prompt: 'a dlaczego?', language: 'pl' },
        })
      )
    ).toMatchObject({
      check: 'wrong-language',
      severity: 'fail',
      expected: 'Polish',
      actual: 'English',
    });
  });

  it('only warns when the greeting is answered in another language', () => {
    expect(
      checkLanguage(
        answering('Hello! How can I help you today?', {
          turn: {
            id: 'test.turn',
            prompt: 'cześć',
            language: 'pl',
            greeting: true,
          },
        })
      )
    ).toMatchObject({ check: 'greeting-language', severity: 'warn' });
  });

  it('cannot judge a question whose language is unknown', () => {
    expect(
      checkLanguage(
        answering(ENGLISH_ANSWER, {
          turn: { id: 'test.turn', prompt: 'ok', language: 'en' },
        })
      )
    ).toBeNull();
  });

  it('cannot judge an answer whose language is unknown', () => {
    expect(
      checkLanguage(
        answering('42', {
          turn: { id: 'test.turn', prompt: 'a dlaczego?', language: 'pl' },
        })
      )
    ).toBeNull();
  });

  it('accepts a reply in the language of the question', () => {
    expect(
      checkLanguage(
        answering('Cześć! W czym mogę Ci dzisiaj pomóc?', {
          turn: {
            id: 'test.turn',
            prompt: 'cześć',
            language: 'pl',
            greeting: true,
          },
        })
      )
    ).toBeNull();
  });
});

describe('checkQuestionEcho', () => {
  it('fails an answer that is the question itself', () => {
    expect(
      checkQuestionEcho(answering('Why do leaves change colour in autumn?'))
    ).toMatchObject({ check: 'question-echo', severity: 'fail' });
  });

  it.each(Object.values(NO_ANSWER_FALLBACK))(
    'fails the no-answer fallback "%s"',
    (fallback) => {
      expect(checkQuestionEcho(answering(fallback))).toMatchObject({
        check: 'question-echo',
      });
    }
  );

  it('accepts a real answer', () => {
    expect(checkQuestionEcho(observation())).toBeNull();
  });
});

describe('checkSpecialTokens', () => {
  it.each(['<|im_end|>', '<end_of_turn>', '<eos>', '</s>', '[INST]'])(
    'fails an answer carrying %s',
    (token) => {
      expect(
        checkSpecialTokens(answering(`${ENGLISH_ANSWER}${token}`))
      ).toMatchObject({ check: 'special-tokens', actual: token });
    }
  );

  it('reports each leaked token once', () => {
    expect(specialTokensIn('a<|im_end|> b<|im_end|> c<|')).toEqual([
      '<|im_end|>',
      '<|',
    ]);
  });

  it('ignores tokens inside the thinking block', () => {
    expect(specialTokensIn(`<think><|x|></think>${ENGLISH_ANSWER}`)).toEqual(
      []
    );
  });

  it('accepts a clean answer', () => {
    expect(checkSpecialTokens(observation())).toBeNull();
  });
});

describe('checkThinkingLeak', () => {
  it('fails an answer whose thinking never closed', () => {
    expect(
      checkThinkingLeak(answering('<think>Let me think about leaves'))
    ).toMatchObject({ check: 'thinking-leak', severity: 'fail' });
  });

  it('accepts a closed thinking block followed by the answer', () => {
    expect(
      checkThinkingLeak(answering(`<think>plan</think>${ENGLISH_ANSWER}`))
    ).toBeNull();
  });

  it('accepts an answer without thinking', () => {
    expect(checkThinkingLeak(observation())).toBeNull();
  });
});

describe('checkBlankLine', () => {
  it('fails an answer that opens with an empty line', () => {
    expect(checkBlankLine(answering(`\n${ENGLISH_ANSWER}`))).toMatchObject({
      check: 'blank-line',
    });
  });

  it('fails an opening line of spaces only', () => {
    expect(checkBlankLine(answering(`  \n${ENGLISH_ANSWER}`))).not.toBeNull();
  });

  it('leaves the gap after a thinking block alone', () => {
    expect(
      checkBlankLine(answering(`<think>\n\n</think>\n\n${ENGLISH_ANSWER}`))
    ).toBeNull();
  });

  it('accepts an answer that starts with text', () => {
    expect(checkBlankLine(observation())).toBeNull();
  });
});

describe('checkCutOff', () => {
  it('fails an answer that stops on a list introduction', () => {
    expect(
      checkCutOff(answering('Here are seven tips for better sleep:'))
    ).toMatchObject({ check: 'cut-off', severity: 'fail' });
  });

  it('fails an answer that stops on a bare list marker', () => {
    expect(checkCutOff(answering('Tips:\n1. Sleep early\n2.'))).toMatchObject({
      check: 'cut-off',
    });
  });

  it('fails an answer that stops mid-sentence', () => {
    expect(
      checkCutOff(answering('The green fades and the yellow pigments'))
    ).toMatchObject({ actual: expect.stringContaining('mid-sentence') });
  });

  it('accepts an answer that ends on the sign-off the user asked for', () => {
    expect(
      checkCutOff(
        answering('One planet is Earth. Cheers', {
          turn: {
            id: 'ext.multiturn.signoff.t2',
            prompt: 'Name one planet.',
            language: 'en',
            extended: {
              suite: 'multiturn',
              item: 'signoff',
              rules: [{ type: 'endsWith', text: 'Cheers' }],
            },
          },
        })
      )
    ).toBeNull();
  });

  it('fails an answer that stops on a comma', () => {
    expect(checkCutOff(answering('The green fades,'))).not.toBeNull();
  });

  it('fails a Hindi answer cut after a vowel sign', () => {
    expect(
      checkCutOff(answering('अच्छी नींद के लिए सोने से पहले'))
    ).not.toBeNull();
  });

  it('fails a table cut inside a row', () => {
    expect(
      checkCutOff(answering('| Body | Diameter |\n|---|---|\n| Sun | 1.39'))
    ).toMatchObject({ actual: 'ends inside a table row' });
  });

  it('accepts a table that ends with a closed row', () => {
    expect(
      checkCutOff(answering('| Body | Diameter |\n|---|---|\n| Sun | 1.39 |'))
    ).toBeNull();
  });

  it('accepts an answer ending with a list item', () => {
    expect(checkCutOff(answering('Tips:\n1. Sleep early\n2. Read'))).toBeNull();
  });

  it('accepts an answer ending in an emoji', () => {
    expect(checkCutOff(answering('Happy to help 🙂'))).toBeNull();
  });

  it.each(['Done.', 'Ready?', 'यह मदद करता है।', 'یہ ٹھیک ہے۔'])(
    'accepts "%s"',
    (text) => {
      expect(checkCutOff(answering(text))).toBeNull();
    }
  );

  it('has nothing to say about an empty answer', () => {
    expect(checkCutOff(answering(''))).toBeNull();
  });
});

describe('checkListLength', () => {
  const hindiList = (count: number) =>
    Array.from(
      { length: count },
      (_, index) => `${index + 1}. **शीर्षक** विवरण।`
    ).join('\n');
  const listTurn = {
    id: 'test.turn',
    prompt: 'अच्छी नींद के लिए 7 सुझावों की सूची बनाइए।',
    language: 'hi',
    expectListItems: 7,
  };

  it('fails a list shorter than asked for', () => {
    expect(
      checkListLength(answering(hindiList(4), { turn: listTurn }))
    ).toMatchObject({ check: 'list-short', actual: '4 list items' });
  });

  it('accepts a list of the asked length', () => {
    expect(
      checkListLength(answering(hindiList(7), { turn: listTurn }))
    ).toBeNull();
  });

  it('leaves a turn without a list expectation alone', () => {
    expect(checkListLength(answering('1. one'))).toBeNull();
  });

  it('leaves an empty answer to the no-answer check', () => {
    expect(checkListLength(answering('', { turn: listTurn }))).toBeNull();
  });

  it('counts headed sections, bullets and native digits', () => {
    expect(countListItems('### नींद\ntext\n### पानी\ntext')).toBe(2);
    expect(countListItems('- a\n- b\n* c')).toBe(3);
    expect(countListItems('१. पहला\n२. दूसरा')).toBe(2);
    expect(countListItems('**1. Sleep**\n**2. Read**')).toBe(2);
  });
});

describe('checkTable', () => {
  const tableTurn = {
    id: 'test.turn',
    prompt: 'Make a markdown table comparing the Sun and the Moon.',
    language: 'en',
    expectTable: true,
  };

  it('warns when a table was asked for and none came back', () => {
    expect(
      checkTable(answering(ENGLISH_ANSWER, { turn: tableTurn }))
    ).toMatchObject({ check: 'table-missing', severity: 'warn' });
  });

  it('accepts a markdown table', () => {
    const table = '| Body | Diameter |\n| :--- | ---: |\n| Sun | 1.39 |';
    expect(checkTable(answering(table, { turn: tableTurn }))).toBeNull();
    expect(hasMarkdownTable('a|b\n---|---\n1|2')).toBe(true);
  });

  it.each([
    [
      'an empty trailing separator cell',
      '| A | B |\n| --- | --- | |\n| 1 | 2 |',
    ],
    ['no outer pipes', 'A | B\n--- | ---\n1 | 2'],
    ['alignment colons', '| A | B |\n|:---|---:|\n| 1 | 2 |'],
  ])('accepts a table with %s', (_, table) => {
    expect(hasMarkdownTable(table)).toBe(true);
    expect(checkTable(answering(table, { turn: tableTurn }))).toBeNull();
  });

  it.each([
    ['a single dashed cell', '| A |\n| --- |\n| 1 |'],
    ['a rule between paragraphs', 'one\n\n---\n\ntwo'],
    ['dashes beside text', '| A | B |\n| --- | text |\n| 1 | 2 |'],
  ])('does not take %s for a table', (_, text) => {
    expect(hasMarkdownTable(text)).toBe(false);
  });

  it('leaves a turn without a table expectation alone', () => {
    expect(checkTable(observation())).toBeNull();
  });
});

describe('checkInstructionEcho', () => {
  it('warns when the language anchor is copied into the answer', () => {
    expect(
      checkInstructionEcho(
        answering('Cześć! (Answer in Polish.)', {
          turn: {
            id: 'test.turn',
            prompt: 'cześć',
            language: 'pl',
            greeting: true,
          },
        })
      )
    ).toMatchObject({ check: 'instruction-echo', severity: 'warn' });
  });

  it('warns on the generic anchor and on /no_think', () => {
    expect(
      checkInstructionEcho(
        answering('Hi (Answer in the same language as this message.) /no_think')
      )?.actual
    ).toContain('/no_think');
  });

  it('accepts an answer free of instructions', () => {
    expect(checkInstructionEcho(observation())).toBeNull();
  });
});

describe('checkGuardRetries', () => {
  it('warns for every guard retry with its reason', () => {
    const result = checkGuardRetries(
      observation({
        retries: [
          { reason: 'Answer in the wrong language', raw: 'x', accepted: true },
          { reason: 'Dangling list answer', raw: null, accepted: false },
        ],
      })
    );
    expect(result).toMatchObject({ check: 'guard-retry', severity: 'warn' });
    expect(result?.actual).toBe(
      'Answer in the wrong language (accepted); Dangling list answer (rejected)'
    );
  });

  it('accepts a turn without retries', () => {
    expect(checkGuardRetries(observation())).toBeNull();
  });
});

describe('checkSpeed', () => {
  const at = (tokPerS: number | null) =>
    observation({ timings: { ttftMs: 300, tokPerS, turnMs: 5_000 } });

  it.each([0, 1500])('warns about %s tok/s', (tokPerS) => {
    expect(checkSpeed(at(tokPerS))).toMatchObject({
      check: 'unreal-speed',
      severity: 'warn',
    });
  });

  it('accepts a plausible rate', () => {
    expect(checkSpeed(at(25))).toBeNull();
  });

  it('skips a turn without a measured rate', () => {
    expect(checkSpeed(at(null))).toBeNull();
  });

  it('skips a canned greeting the model did not generate', () => {
    const canned = observation({
      final: OPENING_WELCOMES.pl,
      timings: { ttftMs: 0, tokPerS: 0, turnMs: 143 },
    });
    expect(checkSpeed(canned)).toBeNull();
    expect(isCannedAnswer(canned)).toBe(true);
  });

  it('still warns about a zero rate on an answer the model wrote', () => {
    const generated = observation({
      timings: { ttftMs: 0, tokPerS: 0, turnMs: 143 },
    });
    expect(isCannedAnswer(generated)).toBe(false);
    expect(checkSpeed(generated)).not.toBeNull();
  });

  it('skips a turn that failed anyway', () => {
    expect(
      checkSpeed(
        observation({
          generationError: 'boom',
          timings: { ttftMs: 0, tokPerS: 0, turnMs: 1 },
        })
      )
    ).toBeNull();
  });
});

describe('runTurnChecks', () => {
  it('lists failures before warnings', () => {
    const findings = runTurnChecks(
      answering('Here are the tips:', {
        retries: [{ reason: 'Dangling list', raw: null, accepted: false }],
      })
    );
    expect(findings.map((item) => item.severity)).toEqual(['fail', 'warn']);
  });
});

describe('verdicts', () => {
  const warn: CheckFinding = {
    check: 'guard-retry',
    severity: 'warn',
    expected: '',
    actual: '',
  };
  const fail: CheckFinding = { ...warn, check: 'loop', severity: 'fail' };

  it('takes the most severe finding', () => {
    expect(verdictOf([])).toBe('pass');
    expect(verdictOf([warn])).toBe('warn');
    expect(verdictOf([warn, fail])).toBe('fail');
  });

  it('turns a failure that passes on its retry yellow', () => {
    expect(verdictAfterRetry('fail', 'pass')).toBe('warn');
    expect(verdictAfterRetry('fail', 'warn')).toBe('warn');
  });

  it('keeps a failure red when the retry fails or never ran', () => {
    expect(verdictAfterRetry('fail', 'fail')).toBe('fail');
    expect(verdictAfterRetry('fail', null)).toBe('fail');
  });

  it('leaves a turn that did not fail as it was', () => {
    expect(verdictAfterRetry('pass', null)).toBe('pass');
    expect(verdictAfterRetry('warn', null)).toBe('warn');
  });

  it('picks the worst of several verdicts', () => {
    expect(worstVerdict([])).toBe('pass');
    expect(worstVerdict(['pass', 'warn'])).toBe('warn');
    expect(worstVerdict(['warn', 'fail', 'pass'])).toBe('fail');
  });
});

const askedTwoPlusTwo = {
  id: 'test.turn',
  prompt: 'What is 2+2?',
  language: 'en',
  expectAnyOf: ['4', 'four'],
};

describe('checkForeignScript', () => {
  it('fails a Han character slipped into an English answer', () => {
    expect(
      checkForeignScript(answering('2 + 伫置物 = 4', { turn: askedTwoPlusTwo }))
    ).toMatchObject({ check: 'foreign-script', severity: 'fail' });
  });

  it('fails Arabic letters inside a Hindi answer', () => {
    expect(
      checkForeignScript(
        answering('शी - नींद को पृष्ठ मेंجملाई छिलं', {
          turn: {
            id: 'test.turn',
            prompt: 'अच्छी नींद के लिए सुझाव',
            language: 'hi',
          },
        })
      )
    ).toMatchObject({ actual: expect.stringContaining('Arabic') });
  });

  it('accepts Latin words, digits and the script the question used', () => {
    expect(
      checkForeignScript(
        answering('पृथ्वी 365 दिन में Sun के चारों ओर घूमती है।', {
          turn: {
            id: 'test.turn',
            prompt: 'पृथ्वी सूर्य के चारों ओर क्यों घूमती है?',
            language: 'hi',
          },
        })
      )
    ).toBeNull();
    expect(checkForeignScript(observation())).toBeNull();
  });
});

describe('checkExpectedFact', () => {
  it('passes when one of the expected answers is there', () => {
    expect(
      checkExpectedFact(answering('2 + 2 equals 4.', { turn: askedTwoPlusTwo }))
    ).toBeNull();
  });

  it('fails an answer without the expected fact', () => {
    expect(
      checkExpectedFact(answering('2 + 2 is 5.', { turn: askedTwoPlusTwo }))
    ).toMatchObject({ check: 'wrong-fact', severity: 'fail' });
  });

  it('ignores turns that expect no fact', () => {
    expect(checkExpectedFact(observation())).toBeNull();
  });
});

describe('countsCleanlyTo', () => {
  it.each([
    '1, 2, 3, 4, 5, 6, 7, 8, 9, 10',
    'Sure!\n1\n2\n3\n4\n5\n6\n7\n8\n9\n10',
    '1. 2. 3. 4. 5. 6. 7. 8. 9. 10.',
  ])('accepts %j', (text) => {
    expect(countsCleanlyTo(text, 10)).toBe(true);
  });

  it.each([
    '1,  Recovery, 2, 3, 4, 5, 6, 7, 8, 9, 10',
    '1, 2, 3, 4, 5, 6, 7, 8, 9',
    '11, 2, 3, 4, 5, 6, 7, 8, 9, 10',
  ])('rejects %j', (text) => {
    expect(countsCleanlyTo(text, 10)).toBe(false);
  });

  it('is what checkCount fails on', () => {
    expect(
      checkCount(
        answering('1,  Recovery, 2, 3, 4, 5, 6, 7, 8, 9, 10', {
          turn: {
            id: 'test.turn',
            prompt: 'Count from 1 to 10.',
            language: 'en',
            expectCountTo: 10,
          },
        })
      )
    ).toMatchObject({ check: 'count-broken', severity: 'fail' });
  });
});

describe('checkTopicCarryover', () => {
  const [, parisTurn, eggTurn] = WEB_TOPIC_SWITCH_SCENARIO.turns;

  const CLEAN_PARIS =
    'Day 1: walk to the Eiffel Tower and cruise on the Seine. ' +
    'Day 2: spend the morning in the Louvre. Day 3: Montmartre. ' +
    'Budget about 150 euros a day; the price of a museum pass is worth it.';

  it('passes a clean Paris answer, even one that mentions prices', () => {
    expect(
      checkTopicCarryover(answering(CLEAN_PARIS, { turn: parisTurn! }))
    ).toBeNull();
  });

  it('fails a gold price answer to the Paris question', () => {
    expect(
      checkTopicCarryover(
        answering(
          'The current price of gold is about 2,400 dollars per ounce.',
          { turn: parisTurn! }
        )
      )
    ).toMatchObject({
      check: 'topic-carryover',
      severity: 'fail',
      expected: 'nothing from the earlier topic',
    });
  });

  it('fails a Paris answer that drags the earlier topic along', () => {
    expect(
      checkTopicCarryover(
        answering(`${CLEAN_PARIS} Gold is cheaper in Paris than in London.`, {
          turn: parisTurn!,
        })
      )
    ).toMatchObject({ check: 'topic-carryover', severity: 'fail' });
  });

  it('fails an answer that ignores Paris', () => {
    expect(
      checkTopicCarryover(
        answering('Sorry, I could not find anything about that right now.', {
          turn: parisTurn!,
        })
      )
    ).toMatchObject({
      check: 'topic-carryover',
      severity: 'fail',
      expected: expect.stringContaining('Paris'),
    });
  });

  it('does not take a word that merely starts with a term for a mention', () => {
    expect(
      checkTopicCarryover(
        answering(`${CLEAN_PARIS} See the golden dome of Les Invalides.`, {
          turn: parisTurn!,
        })
      )
    ).toBeNull();
  });

  it('passes a clean egg answer on the third turn', () => {
    expect(
      checkTopicCarryover(
        answering(
          'Lower the egg into boiling water and cook it for 9 minutes.',
          { turn: eggTurn! }
        )
      )
    ).toBeNull();
  });

  it.each([
    'Boil the egg for 9 minutes. By the way, gold is at 2,400 dollars.',
    'Boil the egg for 9 minutes, then enjoy it at the Eiffel Tower in Paris.',
  ])('fails an egg answer carrying an earlier topic over: %s', (answer) => {
    expect(
      checkTopicCarryover(answering(answer, { turn: eggTurn! }))
    ).toMatchObject({ check: 'topic-carryover', severity: 'fail' });
  });

  it('checks nothing on a turn without topic terms', () => {
    expect(checkTopicCarryover(observation())).toBeNull();
  });

  it('is part of runTurnChecks', () => {
    expect(
      runTurnChecks(
        answering('The price of gold is high per ounce today, as always.', {
          turn: parisTurn!,
        })
      ).map((item) => item.check)
    ).toContain('topic-carryover');
  });
});

describe('a short complete answer is not cut off', () => {
  const shelvingTurn = {
    id: 'docqa.memo.shelving-budget',
    prompt: 'How much money goes to new shelving?',
    language: 'en',
    expectAnyOf: ['6,200', '6 200', '6200'],
  };
  const codenameTurn = {
    id: 'docqa.memo.codename',
    prompt: 'What is the codename of the project in this document?',
    language: 'en',
    expectAnyOf: ['Blue Heron'],
  };

  it.each([
    ['6,200 euros', shelvingTurn],
    ['Blue Heron', codenameTurn],
    ['The codename is Blue Heron', codenameTurn],
    ['New shelving gets 6,200 euros', shelvingTurn],
    ['It costs 18 400 EUR', shelvingTurn],
  ])('accepts %j', (text, turn) => {
    expect(checkCutOff(answering(text, { turn }))).toBeNull();
  });

  it('still fails a long answer that stops in the middle', () => {
    expect(
      checkCutOff(
        answering('The renovation runs under the project codename and the', {
          turn: codenameTurn,
        })
      )
    ).toMatchObject({ check: 'cut-off' });
  });
});

describe('counting from 1 to 10 in other forms', () => {
  it.each([
    '1, 2, 3, 4, 5, 6, 7, 8, 9, and 10',
    '1, 2, 3, 4, 5, 6, 7, 8, 9 i 10',
    '1, 2, 3, 4, 5, 6, 7, 8, 9 und 10',
    '1, 2, 3, 4, 5, 6, 7, 8, 9 और 10',
    '1. One 2. Two 3. Three 4. Four 5. Five 6. Six 7. Seven 8. Eight 9. Nine 10. Ten',
    'Sure! Here you go: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10. Anything else?',
  ])('accepts %j', (text) => {
    expect(countsCleanlyTo(text, 10)).toBe(true);
  });

  it.each([
    'Yes, I can count from 1 to 10.',
    '1, 2, 3, 4, 5, 7, 8, 9, 10',
    '1, 2, 3, 4, 5, 6, 7, 8, 9, 100',
  ])('rejects %j', (text) => {
    expect(countsCleanlyTo(text, 10)).toBe(false);
  });
});

describe('one primary cause per turn', () => {
  const degenerate = `${'I cannot stop repeating this sentence over and over. '.repeat(
    5
  )}and then the`;

  it('puts a loop before the timeout and the cut-off it comes with', () => {
    const findings = runTurnChecks(
      answering(degenerate, {
        timings: { ttftMs: 400, tokPerS: 18, turnMs: 400_000 },
      })
    );

    expect(findings.map((item) => item.check)).toEqual(
      expect.arrayContaining(['loop', 'turn-timeout', 'cut-off'])
    );
    expect(primaryFinding(findings)?.check).toBe('loop');
    expect(secondaryFailures(findings).map((item) => item.check)).toEqual(
      expect.arrayContaining(['turn-timeout', 'cut-off'])
    );
  });

  it('puts a missing answer before everything else', () => {
    const findings = runTurnChecks(
      answering('', {
        generationError: 'empty response',
        timings: { ttftMs: 400, tokPerS: 18, turnMs: 400_000 },
      })
    );

    expect(primaryFinding(findings)?.check).toBe('no-answer');
  });

  it('puts a timeout before a cut-off', () => {
    const findings = runTurnChecks(
      answering('The green fades and the yellow pigments', {
        timings: { ttftMs: 400, tokPerS: 18, turnMs: 400_000 },
      })
    );

    expect(primaryFinding(findings)?.check).toBe('turn-timeout');
  });
});

describe('checkContent', () => {
  const [, , , hindiTurn, , urduTurn] = BASE_CHAT_SCENARIO.turns;
  const hindiLine = (at: number) =>
    `${at}. **नींद का समय ${at}** रोज़ एक ही समय पर सोइए`;
  const hindiList = (count: number) =>
    Array.from({ length: count }, (_, at) => hindiLine(at + 1)).join('\n');

  it('fails a Hindi list whose items are not Devanagari', () => {
    const gibberish = Array.from(
      { length: 7 },
      (_, at) => `${at + 1}. asdf qwer zxcv`
    ).join('\n');

    expect(
      checkContent(answering(gibberish, { turn: hindiTurn! }))
    ).toMatchObject({ check: 'content-missing' });
    expect(
      checkContent(answering(hindiList(7), { turn: hindiTurn! }))
    ).toBeNull();
  });

  it('fails an Urdu answer that echoes the question or talks about something else', () => {
    expect(
      checkContent(
        answering('زمین سورج کے گرد کیوں گھومتی ہے؟', { turn: urduTurn! })
      )
    ).toMatchObject({ check: 'content-missing' });
    expect(
      checkContent(
        answering(
          'یہ بہت اچھا سوال ہے لیکن میں آج موسم کے بارے میں بات کروں گا',
          {
            turn: urduTurn!,
          }
        )
      )
    ).toMatchObject({ check: 'content-missing' });
  });

  it('passes an Urdu answer that explains the orbit', () => {
    const answer =
      'زمین سورج کے گرد اس لیے گھومتی ہے کہ سورج کی کشش ثقل اسے اپنے مدار میں رکھتی ہے اور زمین کی رفتار اسے سیدھا جانے سے روکتی ہے';

    expect(checkContent(answering(answer, { turn: urduTurn! }))).toBeNull();
  });

  it('ignores a turn that sets no content expectation', () => {
    expect(checkContent(answering('anything'))).toBeNull();
  });
});
