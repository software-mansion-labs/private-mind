import { createChatTools } from '../utils/tools/chatTools';
import {
  scaleIn,
  scaleMissingNote,
  withoutDigitGrouping,
} from '../utils/tools/amountScale';

const convertUnits = (question: string) => {
  const convertCurrency = jest.fn(
    async (amount: number, from: string, to: string) =>
      `${amount} ${from} = ${(amount * 0.011).toFixed(2)} ${to} at the reference rate`
  );
  const tool = createChatTools({
    now: () => new Date('2026-12-16T12:00:00Z'),
    readDeviceStatus: async () => ({
      batteryLevel: null,
      charging: null,
      freeStorageBytes: null,
      totalStorageBytes: null,
    }),
    convertCurrency,
    question,
  }).tools.find((candidate) => candidate.schema.name === 'convert_units')!;
  return { tool, convertCurrency };
};

const BUDGET_QUESTION =
  'वापस बजट पर: यह राशि लगभग कितने अरब अमेरिकी डॉलर के बराबर है?';

describe('scaleIn', () => {
  it.each([
    ['53,47,315 crore', 1e7],
    ['53.47 lakh crore', 1e12],
    ['करोड़ रुपये', 1e7],
    ['کروڑ روپے', 1e7],
    ['2.5 billion', 1e9],
    ['कितने अरब डॉलर', 1e9],
    ['12.5', 1],
  ])('reads the scale in %s', (text, scale) => {
    expect(scaleIn(text)).toBe(scale);
  });
});

describe('withoutDigitGrouping', () => {
  it('drops Indian and Western grouping commas', () => {
    expect(withoutDigitGrouping('53,47,315')).toBe('5347315');
    expect(withoutDigitGrouping('1,170,708')).toBe('1170708');
  });

  it('leaves a decimal comma alone', () => {
    expect(withoutDigitGrouping('12,5')).toBe('12,5');
  });
});

describe('convert_units with a scale word', () => {
  it('multiplies an amount given in crore before converting it', async () => {
    const { tool, convertCurrency } = convertUnits(BUDGET_QUESTION);
    await tool.execute({ value: '53,47,315 crore', from: 'INR', to: 'USD' });
    expect(convertCurrency).toHaveBeenCalledWith(
      53473150000000,
      'INR',
      'USD',
      undefined
    );
  });

  it('reads the scale from the unit as well', async () => {
    const { tool, convertCurrency } = convertUnits(BUDGET_QUESTION);
    await tool.execute({ value: '53.47', from: 'lakh crore INR', to: 'USD' });
    expect(convertCurrency.mock.calls[0][0]).toBeCloseTo(53.47e12, -6);
  });

  it('warns when a billions question gets a small result from an unscaled amount', async () => {
    const { tool } = convertUnits(BUDGET_QUESTION);
    const result = await tool.execute({
      value: '53473515',
      from: 'INR',
      to: 'USD',
    });
    expect(result).toContain(
      'call convert_units again with that word in value'
    );
  });

  it('does not warn on an ordinary conversion', () => {
    expect(
      scaleMissingNote('How much is 250 dollars in rupees?', 1, 69750)
    ).toBeNull();
  });
});
