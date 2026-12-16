import {
  calculatorResultLeftOut,
  calculatorResultsIn,
  numbersWrittenIn,
} from '../utils/web/agent/calculatorResult';

const MONTHLY_COST = '34.04 * 2500 / 100 / 12 = 70.91666666666667';

describe('calculatorResultsIn', () => {
  it('reads the value of each calculation line', () => {
    expect(
      calculatorResultsIn(`Results for "x"\n${MONTHLY_COST}\n3*95 = 285`)
    ).toEqual([70.91666666666667, 285]);
  });

  it('ignores a line of page text that happens to hold an equals sign', () => {
    expect(calculatorResultsIn('1 USD = 279 PKR today')).toEqual([]);
  });
});

describe('numbersWrittenIn', () => {
  it.each([
    ['70,92 €', 70.92],
    ['1,170,708 rupees', 1170708],
    ['85\\,100 €', 85100],
    ['34{,}04 ct', 34.04],
    ['4084.80', 4084.8],
    ['5 335 zł', 5335],
  ])('reads %s', (text, value) => {
    expect(numbersWrittenIn(text)).toContain(value);
  });
});

describe('calculatorResultLeftOut', () => {
  it('catches an answer that redid the sum and lost a factor of a hundred', () => {
    expect(
      calculatorResultLeftOut(
        '34{,}04 €/kWh × 2500 kWh = 85\\,100 €. Pro Monat: 7 091 €.',
        MONTHLY_COST
      )
    ).toBeCloseTo(70.9167, 3);
  });

  it.each([
    'Das sind etwa 70,92 € pro Monat.',
    'About 71 euros a month.',
    'Monthly cost: €70.9',
  ])('accepts an answer that states the result: %s', (answer) => {
    expect(calculatorResultLeftOut(answer, MONTHLY_COST)).toBeNull();
  });

  it('accepts a large result written in lakh or millions', () => {
    expect(
      calculatorResultLeftOut('लगभग 11.7 लाख रुपये', '3 * 390236 = 1170708')
    ).toBeNull();
    expect(
      calculatorResultLeftOut(
        'about 1.17 million rupees',
        '3 * 390236 = 1170708'
      )
    ).toBeNull();
  });

  it('accepts an answer built on an intermediate result', () => {
    expect(
      calculatorResultLeftOut(
        'Four tickets cost 21,340 rupees.',
        '5335 * 4 = 21340\n21340 / 92 = 231.95652173913044'
      )
    ).toBeNull();
  });

  it('has nothing to check when the turn made no calculation', () => {
    expect(
      calculatorResultLeftOut('It costs 12 €.', 'Results for "x"')
    ).toBeNull();
  });
});
