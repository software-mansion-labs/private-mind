import {
  askWhetherNotesAnswer,
  parseSufficiencyVerdict,
} from '../utils/web/sufficiencyCheck';

describe('parseSufficiencyVerdict', () => {
  it.each([
    ['YES', 'yes'],
    ['No.', 'no'],
    ['  yes, the notes name the architect', 'yes'],
    ['I do not know', 'unclear'],
    ['', 'unclear'],
  ])('reads %j as %s', (raw, verdict) => {
    expect(parseSufficiencyVerdict(raw)).toBe(verdict);
  });
});

describe('askWhetherNotesAnswer', () => {
  it('answers no without asking when there are no notes', async () => {
    const generate = jest.fn(async () => 'YES');
    expect(await askWhetherNotesAnswer('Who?', '  ', generate)).toBe('no');
    expect(generate).not.toHaveBeenCalled();
  });

  it('stops the model as soon as it has said yes or no', async () => {
    const generate = jest.fn(
      async (
        _messages: unknown,
        options?: { isComplete?: (text: string) => boolean }
      ) => {
        expect(options?.isComplete?.('Y')).toBe(false);
        expect(options?.isComplete?.('NO')).toBe(true);
        return 'NO';
      }
    );
    expect(await askWhetherNotesAnswer('Who?', 'notes', generate)).toBe('no');
  });

  it('counts a failed generation as unclear rather than as a no', async () => {
    const generate = jest.fn(async () => {
      throw new Error('busy');
    });
    expect(await askWhetherNotesAnswer('Who?', 'notes', generate)).toBe(
      'unclear'
    );
  });
});
