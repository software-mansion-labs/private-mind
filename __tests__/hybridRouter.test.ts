import {
  answersFromDocumentsOnly,
  checkedGeneral,
  containsPersonalData,
  hybridJudgeMessages,
  hybridSortingPrefix,
  judgedHard,
  judgeHasDecided,
  personalCheckHasDecided,
  personalCheckMessages,
  routeHybridTurn,
  tellsAboutOwnLife,
} from '../utils/hybridRouter';

const plainTurn = (question: string) => ({
  question,
  hasAttachment: false,
  usesSources: false,
  usesWeb: false,
});

const judgeSaying = (verdict: string) => jest.fn().mockResolvedValue(verdict);

const phoneModelSaying = (verdict: string, personalCheck: string) =>
  jest.fn().mockResolvedValueOnce(verdict).mockResolvedValueOnce(personalCheck);

describe('personal data', () => {
  it.each([
    'write to javier.morales@hotmail.com that I am late',
    'my card is 4111 1111 1111 1111, is that visa',
    'call me on +48 601 234 567',
    'moje hasło to Zima2026, czy jest silne',
    'IBAN DE89 3704 0044 0532 0130 00 stimmt das',
  ])('is seen in "%s"', (question) => {
    expect(containsPersonalData(question)).toBe(true);
  });

  it.each([
    'what is 12 + 49',
    'why did the Roman empire fall in 476',
    'explain how a pin tumbler lock works',
  ])('is not seen in "%s"', (question) => {
    expect(containsPersonalData(question)).toBe(false);
  });
});

describe("a message about the writer's own life", () => {
  it.each([
    'i owe about 23k on credit cards and make 3200 a month after tax, walk me through avalanche vs snowball',
    'i was diagnosed with type 2 diabetes in march and my a1c is 8.1, build me a meal plan',
    'im 34 and my doctor says my ldl is 190, should i start a statin or try diet first',
    'Zarabiam 6200 zł na rękę i mam 40 tys. długu na karcie, ułóż mi plan spłaty',
    'moja zona anna ma cukrzyce i lekarz zmienil jej dawke insuliny',
    'Mein Chef hat mir gekündigt, was kann ich tun',
    "I'm 52 and have 40k saved, no pension. build me a plan to retire at 67",
    'make a budget for us, we have 3 kids, one income of 3200',
  ])('is kept on the phone: "%s"', (question) => {
    expect(tellsAboutOwnLife(question)).toBe(true);
  });

  it.each([
    'Compare a 15-year and a 30-year mortgage on 300k at 6 percent with the payment maths',
    'Wyjaśnij mechanizm działania inhibitorów pompy protonowej i skutki długiego stosowania',
    'Porównaj kredyt o stałej i zmiennej stopie na 25 lat przy 400 tys. zł, z wyliczeniem rat',
    'Why does my React component re-render on every keystroke',
    'explain how statins lower LDL and what their side effects are',
  ])('does not hold back a general question: "%s"', (question) => {
    expect(tellsAboutOwnLife(question)).toBe(false);
  });
});

describe('the sorting conversation', () => {
  it('asks about a message right after the opening every question shares', () => {
    const messages = hybridJudgeMessages('prove it');

    expect(messages.slice(0, -1)).toEqual(hybridSortingPrefix);
    expect(messages.at(-1)).toEqual({
      role: 'user',
      content: 'Message: prove it',
    });
  });

  it('asks whether a hard message is personal as the next turn of the same conversation', () => {
    const judged = hybridJudgeMessages('prove it');

    expect(personalCheckMessages('prove it')).toEqual([
      ...judged,
      { role: 'assistant', content: 'HARD' },
      { role: 'user', content: 'Personal?' },
    ]);
  });

  it('shows both answers for every example, so the second question needs no instructions of its own', () => {
    const turns = hybridSortingPrefix.slice(1);

    expect(hybridSortingPrefix[0].role).toBe('system');
    expect(turns.length % 4).toBe(0);
    turns.forEach((turn, index) => {
      expect(turn.role).toBe(index % 2 === 0 ? 'user' : 'assistant');
      if (index % 4 === 2) expect(turn.content).toBe('Personal?');
    });
  });
});

describe('reading the judge', () => {
  it('sends only a clear HARD to the bigger model', () => {
    expect(judgedHard('HARD')).toBe(true);
    expect(judgedHard(' hard.')).toBe(true);
    expect(judgedHard('EASY')).toBe(false);
    expect(judgedHard('PRIVATE')).toBe(false);
    expect(judgedHard('HARD or PRIVATE')).toBe(false);
    expect(judgedHard('')).toBe(false);
  });

  it('keeps a question whose first answer is a word meant for the personal check', () => {
    expect(judgedHard('GENERAL')).toBe(false);
    expect(judgedHard('PERSONAL')).toBe(false);
    expect(judgeHasDecided('UNCLEAR')).toBe(true);
  });

  it('stops listening once a verdict is there', () => {
    expect(judgeHasDecided('PRIV')).toBe(false);
    expect(judgeHasDecided('PRIVATE')).toBe(true);
  });
});

describe('reading the personal check', () => {
  it('lets only a clear GENERAL leave the phone', () => {
    expect(checkedGeneral('GENERAL')).toBe(true);
    expect(checkedGeneral(' general.')).toBe(true);
    expect(checkedGeneral('PERSONAL')).toBe(false);
    expect(checkedGeneral('UNCLEAR')).toBe(false);
    expect(checkedGeneral('GENERAL or PERSONAL')).toBe(false);
    expect(checkedGeneral('')).toBe(false);
  });

  it('stops listening once an answer is there', () => {
    expect(personalCheckHasDecided('GENER')).toBe(false);
    expect(personalCheckHasDecided('UNCLEAR')).toBe(true);
  });
});

describe('routing a turn', () => {
  it('sends a hard question that says nothing personal to the bigger model', async () => {
    await expect(
      routeHybridTurn(
        plainTurn('prove it'),
        phoneModelSaying('HARD', 'GENERAL')
      )
    ).resolves.toBe('bigger');
  });

  it.each(['PERSONAL', 'UNCLEAR', ''])(
    'keeps a hard question on the phone when the personal check says "%s"',
    async (personalCheck) => {
      await expect(
        routeHybridTurn(
          plainTurn('compare my options'),
          phoneModelSaying('HARD', personalCheck)
        )
      ).resolves.toBe('phone');
    }
  );

  it('asks the judge first and the personal check second, each with its own stop rule', async () => {
    const phoneModel = phoneModelSaying('HARD', 'GENERAL');

    await routeHybridTurn(plainTurn('prove it'), phoneModel);

    expect(phoneModel.mock.calls).toEqual([
      [hybridJudgeMessages('prove it'), judgeHasDecided],
      [personalCheckMessages('prove it'), personalCheckHasDecided],
    ]);
  });

  it('skips the personal check for a question the judge keeps on the phone', async () => {
    const phoneModel = phoneModelSaying('EASY', 'GENERAL');

    await expect(routeHybridTurn(plainTurn('hi'), phoneModel)).resolves.toBe(
      'phone'
    );
    expect(phoneModel).toHaveBeenCalledTimes(1);
  });

  it('keeps the question on the phone when the judge says nothing', async () => {
    await expect(
      routeHybridTurn(plainTurn('prove it'), judgeSaying(''))
    ).resolves.toBe('phone');
  });

  it.each([
    ['personal data', { question: 'mail a@b.co about the proof' }],
    [
      "the writer's own health",
      { question: 'my doctor says my ldl is 190, compare my options' },
    ],
    ['an attachment', { hasAttachment: true }],
    ['sources', { usesSources: true }],
    ['web search', { usesWeb: true }],
  ])(
    'keeps a turn with %s on the phone without asking the judge',
    async (_, part) => {
      const judge = judgeSaying('HARD');

      await expect(
        routeHybridTurn({ ...plainTurn('prove it'), ...part }, judge)
      ).resolves.toBe('phone');
      expect(judge).not.toHaveBeenCalled();
    }
  );
});

describe('a turn that answers from documents only', () => {
  const nothing = {
    hasImage: false,
    hasDocument: false,
    usesSources: false,
    usesWeb: false,
  };

  it.each([
    ['a file attached to the message', { hasDocument: true }],
    ['a source switched on in the chat', { usesSources: true }],
  ])('is one with %s', (_, material) => {
    expect(answersFromDocumentsOnly({ ...nothing, ...material })).toBe(true);
  });

  it.each([
    ['nothing attached', {}],
    ['a photo next to the file', { hasDocument: true, hasImage: true }],
    ['web search on in the chat', { usesSources: true, usesWeb: true }],
  ])('is not one with %s', (_, material) => {
    expect(answersFromDocumentsOnly({ ...nothing, ...material })).toBe(false);
  });
});
