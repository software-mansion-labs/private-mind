import { normalized, sentenceEnds } from '../utils/read-aloud/sentences';

describe('sentenceEnds', () => {
  it('ends a sentence before a capitalised word', () => {
    expect(sentenceEnds('It is done. Next one follows.')).toEqual([11]);
  });

  it.each([
    ['English', 'We spoke with Dr. Smith about it.'],
    ['Polish', 'Spotkanie jest o godz. Piątej wieczorem.'],
    ['German', 'Das gilt bspw. Hamburg und Berlin.'],
    ['Spanish', 'Hablamos con la Sra. García sobre eso.'],
    ['Spanish title', 'Llamó la Dra. Pérez esta mañana.'],
    ['French', 'Nous avons vu Mme. Dupont hier soir.'],
    ['French reference', 'Voir env. Trois cents mètres plus loin.'],
    ['Italian', 'Ha parlato con il Dott. Rossi ieri.'],
    ['Italian etcetera', 'Pane, latte ecc. Tutto era pronto.'],
    ['Portuguese', 'Falámos com o Sr. Silva ontem.'],
    ['Portuguese page', 'Veja a pág. Dez do livro.'],
  ])('does not end a sentence after a %s abbreviation', (_, text) => {
    expect(sentenceEnds(text)).toEqual([]);
  });
});

describe('normalized', () => {
  it('collapses every run of whitespace into one space', () => {
    expect(normalized('  a \n\t b   c ')).toBe('a b c');
  });
});
