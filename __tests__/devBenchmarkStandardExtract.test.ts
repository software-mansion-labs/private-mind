import {
  containsFact,
  extractLetter,
  extractNumber,
  numbersMatch,
  optionLetters,
} from '../utils/devBenchmark/standard/extract';

describe('standard answer extraction: numbers', () => {
  it.each([
    ['Answer: 18', 18],
    ['She makes 9 * 2 = 18 dollars.\nAnswer: 18', 18],
    ['**Answer: $1,000**', 1000],
    ['Answer: 1000', 1000],
    ['So the total is 1,250.50 dollars.', 1250.5],
    ['The answer is 3,5 hours', 3.5],
    ['Answer: 18.', 18],
    ['Answer: 18.00', 18],
    ['Answer: -4', -4],
    ['He has 5 apples and then 7 more, so 12 in total.', 12],
    ['Answer: <number>\nIt is 42', 42],
    ['Antwort: 21', 21],
    ['उत्तर: ३', 3],
    ['The answer is 5 (not 7)', 5],
    ['<think>maybe 99</think>Answer: 6', 6],
  ])('reads %j as %s', (text, expected) => {
    expect(extractNumber(text)).toBe(expected);
  });

  it('finds no number in an answer without digits', () => {
    expect(extractNumber('I cannot tell')).toBeNull();
  });

  it('matches within a tolerance and never on null', () => {
    expect(numbersMatch(3.0000001, 3)).toBe(true);
    expect(numbersMatch(3.1, 3)).toBe(false);
    expect(numbersMatch(null, 3)).toBe(false);
  });
});

describe('standard answer extraction: letters', () => {
  const abcd = optionLetters(4);

  it.each([
    ['B', 'B'],
    ['b', null],
    ['(C)', 'C'],
    ['D.', 'D'],
    ['C\n\nBecause the second step follows from the first.', 'C'],
    ['**A**', 'A'],
    ['B) the second one', 'B'],
    ['The answer is (B).', 'B'],
    ['The correct answer is **C**: because it is true', 'C'],
    ['Answer: D', 'D'],
    ['Option A is wrong, but the answer is B', 'B'],
    ['Antwort: C', 'C'],
    ['<think>A or B</think>\nAnswer: D', 'D'],
    ['A dog barks at the moon', null],
    ['The answer is a coin', null],
  ])('reads %j as %s', (text, expected) => {
    expect(extractLetter(text, abcd)).toBe(expected);
  });

  it('ignores a letter outside the options', () => {
    expect(extractLetter('Answer: E', abcd)).toBeNull();
    expect(extractLetter('Answer: E', optionLetters(6))).toBe('E');
  });

  it('falls back to the one choice the answer repeats', () => {
    const choices = ['Paris', 'London', 'Berlin', 'Madrid'];

    expect(extractLetter('It is Berlin.', abcd, choices)).toBe('C');
    expect(extractLetter('Paris or London', abcd, choices)).toBeNull();
  });
});

describe('standard answer extraction: needle facts', () => {
  it.each([
    ['4817-TANGO', true],
    ['The code is **4817-tango**.', true],
    ['4817 TANGO', false],
    ['I could not find it', false],
  ])('looks for the code in %j', (text, found) => {
    expect(containsFact(text, '4817-TANGO')).toBe(found);
  });
});
