import { readAloudLanguagesMatching } from '../utils/readAloudVoices';

describe('readAloudLanguagesMatching', () => {
  it('lists every language for an empty query', () => {
    expect(readAloudLanguagesMatching('  ')).toEqual([
      'de',
      'en',
      'es',
      'fr',
      'it',
      'pl',
      'pt',
    ]);
  });

  it('finds a language by its English name', () => {
    expect(readAloudLanguagesMatching('germ')).toEqual(['de']);
  });

  it('finds a language by its own name, ignoring accents and case', () => {
    expect(readAloudLanguagesMatching('ESPANOL')).toEqual(['es']);
    expect(readAloudLanguagesMatching('français')).toEqual(['fr']);
    expect(readAloudLanguagesMatching('polski')).toEqual(['pl']);
  });

  it('finds a language by its code', () => {
    expect(readAloudLanguagesMatching('pt')).toEqual(['pt']);
  });

  it('returns nothing when no language matches', () => {
    expect(readAloudLanguagesMatching('klingon')).toEqual([]);
  });
});
