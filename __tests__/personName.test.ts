import { contactQueryOf, nameMatchesQuery } from '../utils/tools/personName';

describe('contactQueryOf', () => {
  it.each([
    ['do mamy', 'mamy'],
    ['dla Ani', 'Ani'],
    ['to Tomasz', 'Tomasz'],
    ['टोमाश को', 'टोमाश'],
    ['Ania Kowalska', 'Ania Kowalska'],
    ['do', 'do'],
  ])('looks up %p as %p', (text, query) => {
    expect(contactQueryOf(text)).toBe(query);
  });

  it('finds the contact Mama from "do mamy"', () => {
    expect(nameMatchesQuery(contactQueryOf('do mamy'))('Mama')).toBe(true);
  });
});
