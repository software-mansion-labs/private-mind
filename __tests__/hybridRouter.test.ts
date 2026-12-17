import {
  containsPersonalData,
  judgedHard,
  judgeHasDecided,
  routeHybridTurn,
} from '../utils/hybridRouter';

const plainTurn = (question: string) => ({
  question,
  hasAttachment: false,
  usesSources: false,
  usesWeb: false,
});

const judgeSaying = (verdict: string) => jest.fn().mockResolvedValue(verdict);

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

describe('reading the judge', () => {
  it('sends only a clear HARD to the bigger model', () => {
    expect(judgedHard('HARD')).toBe(true);
    expect(judgedHard(' hard.')).toBe(true);
    expect(judgedHard('EASY')).toBe(false);
    expect(judgedHard('PRIVATE')).toBe(false);
    expect(judgedHard('HARD or PRIVATE')).toBe(false);
    expect(judgedHard('')).toBe(false);
  });

  it('stops listening once a verdict is there', () => {
    expect(judgeHasDecided('PRIV')).toBe(false);
    expect(judgeHasDecided('PRIVATE')).toBe(true);
  });
});

describe('routing a turn', () => {
  it('sends a question the judge calls hard to the bigger model', async () => {
    await expect(
      routeHybridTurn(plainTurn('prove it'), judgeSaying('HARD'))
    ).resolves.toBe('bigger');
  });

  it('keeps the question on the phone when the judge says nothing', async () => {
    await expect(
      routeHybridTurn(plainTurn('prove it'), judgeSaying(''))
    ).resolves.toBe('phone');
  });

  it.each([
    ['personal data', { question: 'mail a@b.co about the proof' }],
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
