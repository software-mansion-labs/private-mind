import { calculate } from '../utils/tools/calculator';

const valueOf = (expression: string) => {
  const result = calculate(expression);
  return result.ok ? result.value : result.error;
};

describe('calculate', () => {
  it.each([
    ['17*23', 391],
    ['2 + 3 * 4', 14],
    ['(2 + 3) * 4', 20],
    ['2^10', 1024],
    ['2**3', 8],
    ['2^3^2', 512],
    ['-2^2', -4],
    ['10 - -3', 13],
    ['1200 / 16', 75],
    ['0.1 + 0.2', 0.3],
    ['15% * 80', 12],
    ['sqrt(144) + abs(-3)', 15],
    ['round(2/3, 2)', 0.67],
    ['max(3, 9, 4)', 9],
    ['12 × 3', 36],
    ['12 x 3', 36],
    ['84 ÷ 4', 21],
    ['1,250 * 2', 2500],
    ['38 000 000 / 16', 2375000],
    ['2 * pi', 6.2831853072],
    ['3 + 4 =', 7],
  ])('%s = %s', (expression, expected) => {
    expect(valueOf(expression)).toBe(expected);
  });

  it.each([
    ['empty', ''],
    ['division by zero', '1/0'],
    ['unbalanced', '(2+3'],
    ['words', 'two plus two'],
    ['code', 'process.exit()'],
    ['dangling operator', '2 +'],
    ['unknown function', 'exec(1)'],
  ])('rejects %s', (_label, expression) => {
    expect(calculate(expression).ok).toBe(false);
  });

  it('rejects an expression too long to be arithmetic a model meant', () => {
    expect(calculate('1+'.repeat(150) + '1').ok).toBe(false);
  });
});
