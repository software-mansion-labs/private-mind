import { devanagariToLatin } from '../utils/tools/devanagariToLatin';

describe('devanagariToLatin', () => {
  it.each([
    ['अनिया', 'aniya'],
    ['अनिल', 'anil'],
    ['संजय', 'sanjay'],
    ['प्रिया शर्मा', 'priya sharma'],
    ['राहुल', 'rahul'],
    ['माँ', 'man'],
  ])('writes %s as %s', (name, latin) => {
    expect(devanagariToLatin(name)).toBe(latin);
  });

  it('leaves a name without Devanagari as it is', () => {
    expect(devanagariToLatin('Anna Kowalska')).toBe('Anna Kowalska');
  });

  it('keeps Latin letters mixed into a Devanagari name', () => {
    expect(devanagariToLatin('अनिया (Ania)')).toBe('aniya (Ania)');
  });
});
