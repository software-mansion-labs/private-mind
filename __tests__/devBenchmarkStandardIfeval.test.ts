import {
  checkInstruction,
  failedInstructions,
  paragraphCountByDivider,
  SUPPORTED_INSTRUCTIONS,
  wordCount,
} from '../utils/devBenchmark/standard/ifeval';
import { IFEVAL_ITEMS } from '../utils/devBenchmark/standard/items';

const ok = (id: string, kwargs: Record<string, unknown>, text: string) =>
  checkInstruction({ id, kwargs }, text).ok;

describe('IFEval instruction checks', () => {
  it('forbids commas', () => {
    expect(ok('punctuation:no_comma', {}, 'No commas here.')).toBe(true);
    expect(ok('punctuation:no_comma', {}, 'One, two')).toBe(false);
  });

  it('checks the case of the whole answer', () => {
    expect(ok('change_case:english_lowercase', {}, 'all lower 1.')).toBe(true);
    expect(ok('change_case:english_lowercase', {}, 'Not lower')).toBe(false);
    expect(ok('change_case:english_capital', {}, 'ALL CAPS 1.')).toBe(true);
    expect(ok('change_case:english_capital', {}, 'ALL caps')).toBe(false);
  });

  it('limits the words and the sentences', () => {
    const lessThan = { relation: 'less than', num_words: 5 };
    expect(
      ok('length_constraints:number_words', lessThan, 'one two three')
    ).toBe(true);
    expect(
      ok('length_constraints:number_words', lessThan, 'one two three four five')
    ).toBe(false);
    expect(
      ok(
        'length_constraints:number_sentences',
        { relation: 'less than', num_sentences: 3 },
        'First. Second!'
      )
    ).toBe(true);
    expect(
      ok(
        'length_constraints:number_sentences',
        { relation: 'less than', num_sentences: 3 },
        'First. Second! Third? Fourth.'
      )
    ).toBe(false);
    expect(wordCount('Zażółć gęślą jaźń')).toBe(3);
  });

  it('counts paragraphs split by the markdown divider', () => {
    const kwargs = { num_paragraphs: 3 };
    expect(paragraphCountByDivider('a\n***\nb\n***\nc')).toBe(3);
    expect(
      ok('length_constraints:number_paragraphs', kwargs, 'a\n***\nb\n***\nc')
    ).toBe(true);
    expect(
      ok('length_constraints:number_paragraphs', kwargs, 'a\n***\nb')
    ).toBe(false);
    expect(paragraphCountByDivider('a\n***\n\n***\nc')).toBeNull();
  });

  it('wants exactly N bullet points', () => {
    const kwargs = { num_bullets: 3 };
    expect(
      ok('detectable_format:number_bullet_lists', kwargs, '* a\n* b\n- c')
    ).toBe(true);
    expect(
      ok('detectable_format:number_bullet_lists', kwargs, '* a\n* b\n* c\n* d')
    ).toBe(false);
  });

  it('wants valid JSON, with or without a code fence', () => {
    expect(ok('detectable_format:json_format', {}, '{"a": 1}')).toBe(true);
    expect(
      ok('detectable_format:json_format', {}, '```json\n{"a": 1}\n```')
    ).toBe(true);
    expect(ok('detectable_format:json_format', {}, 'Here: {"a": 1}')).toBe(
      false
    );
  });

  it('requires and forbids keywords', () => {
    const wanted = { keywords: ['Netflix', 'binge'] };
    expect(ok('keywords:existence', wanted, 'I binge on netflix')).toBe(true);
    expect(ok('keywords:existence', wanted, 'I binge')).toBe(false);
    const forbidden = { forbidden_words: ['man', 'song'] };
    expect(ok('keywords:forbidden_words', forbidden, 'A human story')).toBe(
      true
    );
    expect(ok('keywords:forbidden_words', forbidden, 'A man sings')).toBe(
      false
    );
  });

  it('counts keyword frequency against a relation', () => {
    const kwargs = { keyword: 'replied', relation: 'at least', frequency: 2 };
    expect(ok('keywords:frequency', kwargs, 'She replied. He replied.')).toBe(
      true
    );
    expect(ok('keywords:frequency', kwargs, 'She replied.')).toBe(false);
  });

  it('checks how the answer ends and whether it is quoted', () => {
    const end = { end_phrase: 'Is there anything else I can help with?' };
    expect(
      ok(
        'startend:end_checker',
        end,
        'Poem.\nIs there anything else I can help with?'
      )
    ).toBe(true);
    expect(ok('startend:end_checker', end, 'Poem.')).toBe(false);
    expect(ok('startend:quotation', {}, '"Wrapped"')).toBe(true);
    expect(ok('startend:quotation', {}, 'Not wrapped')).toBe(false);
  });

  it('wants a title, highlights and placeholders', () => {
    expect(ok('detectable_format:title', {}, '<<A riddle>>\nBody')).toBe(true);
    expect(ok('detectable_format:title', {}, '<<>>\nBody')).toBe(false);
    expect(
      ok(
        'detectable_format:number_highlighted_sections',
        { num_highlights: 2 },
        'a *one* and **two**'
      )
    ).toBe(true);
    expect(
      ok(
        'detectable_format:number_highlighted_sections',
        { num_highlights: 2 },
        'a *one*'
      )
    ).toBe(false);
    expect(
      ok(
        'detectable_content:number_placeholders',
        { num_placeholders: 1 },
        'Hi [name]'
      )
    ).toBe(true);
  });

  it('counts the words written in capitals', () => {
    const kwargs = { capital_relation: 'less than', capital_frequency: 3 };
    expect(
      ok('change_case:capital_word_frequency', kwargs, 'a RIDDLE here')
    ).toBe(true);
    expect(ok('change_case:capital_word_frequency', kwargs, 'A B C D')).toBe(
      false
    );
  });

  it('judges the visible answer only and reports every broken instruction', () => {
    const instructions = [
      { id: 'punctuation:no_comma', kwargs: {} },
      { id: 'change_case:english_lowercase', kwargs: {} },
    ];

    expect(
      failedInstructions(instructions, '<think>Hmm, ok</think>fine and quiet')
    ).toEqual([]);
    expect(failedInstructions(instructions, 'Loud, and Wrong')).toEqual([
      'punctuation:no_comma',
      'change_case:english_lowercase',
    ]);
  });

  it('fails an instruction it does not know instead of passing it', () => {
    expect(ok('made:up', {}, 'anything')).toBe(false);
  });

  it('implements every instruction the selected items use', () => {
    const used = IFEVAL_ITEMS.flatMap((item) =>
      item.instructions.map((instruction) => instruction.id)
    );

    expect(used.filter((id) => !SUPPORTED_INSTRUCTIONS.includes(id))).toEqual(
      []
    );
  });
});
