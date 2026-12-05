import {
  cleanEnglishQuery,
  englishQueryFor,
  needsEnglishQuery,
} from '../utils/web/englishQuery';

describe('cleanEnglishQuery', () => {
  it.each([
    [
      'Doris Salcedo Rolf Schock Prize year',
      'Doris Salcedo Rolf Schock Prize year',
    ],
    ['Query: "Buriticá founding year"', 'Buriticá founding year'],
    ['  Uzo Njoku birth year\nThis query finds…', 'Uzo Njoku birth year'],
  ])('keeps the query line of %j', (raw, expected) => {
    expect(cleanEnglishQuery(raw)).toBe(expected);
  });

  it.each([
    'डोरिस सालसेडो पुरस्कार',
    '{"queries": ["Doris Salcedo"]}',
    '<think>',
    'ok',
    '',
  ])('rejects %j', (raw) => {
    expect(cleanEnglishQuery(raw)).toBeNull();
  });
});

describe('englishQueryFor', () => {
  it('does not spend a generation on a question already in English', async () => {
    const generate = jest.fn(async () => 'anything');
    expect(
      await englishQueryFor('What year was Uzo Njoku born?', generate)
    ).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });

  it('asks for one line and stops the model once the line ends', async () => {
    const generate = jest.fn(
      async (
        _messages: unknown,
        options?: { isComplete?: (text: string) => boolean }
      ) => {
        expect(options?.isComplete?.('Uzo Njoku')).toBe(false);
        expect(options?.isComplete?.('Uzo Njoku birth year\n')).toBe(true);
        return 'Uzo Njoku birth year\n';
      }
    );
    expect(
      await englishQueryFor(
        'नाइजीरियाई कलाकार उज़ो न्जोकू का जन्म किस साल हुआ था?',
        generate
      )
    ).toBe('Uzo Njoku birth year');
  });

  it('falls back to no English query when the model fails', async () => {
    const generate = jest.fn(async () => {
      throw new Error('busy');
    });
    expect(
      await englishQueryFor('W którym roku założono gminę Buriticá?', generate)
    ).toBeNull();
  });

  it('recognises which questions need one', () => {
    expect(needsEnglishQuery('W którym roku założono gminę Buriticá?')).toBe(
      true
    );
    expect(needsEnglishQuery('What year was Uzo Njoku born?')).toBe(false);
  });
});
