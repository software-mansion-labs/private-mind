import {
  expectedAnswerShape,
  pagesHoldAnswerShape,
  refinedKeywordQuery,
} from '../utils/web/answerShape';
import type { WebSearchResult } from '../utils/web/types';

const page = (content: string): WebSearchResult => ({
  title: 'page',
  url: 'https://example.com/a',
  snippet: '',
  content,
});

describe('expectedAnswerShape', () => {
  it.each([
    'In which year did Julia Rucklidge earn a Bachelor of Science from McGill?',
    'What year was Nigerian artist Uzo Njoku born?',
    'On what day, month, and year did Jacob H. Bromwell die?',
    'W którym roku założono gminę Buriticá?',
    'In welchem Jahr wurde die Cunningham Dance Foundation gegründet?',
    'नाइजीरियाई कलाकार उज़ो न्जोकू का जन्म किस साल हुआ था?',
  ])('expects a year for %s', (question) => {
    expect(expectedAnswerShape(question)).toBe('year');
  });

  it.each([
    'Who won the 2025 Nobel Prize in Physics?',
    'What is the durability of the Istarelle spear?',
    'Jaka jest pogoda w Warszawie?',
  ])('expects nothing in particular for %s', (question) => {
    expect(expectedAnswerShape(question)).toBeNull();
  });
});

describe('pagesHoldAnswerShape', () => {
  const question =
    'In which year did Julia Rucklidge earn a Bachelor of Science from McGill University?';

  it('finds a year in a sentence that names the subject', () => {
    expect(
      pagesHoldAnswerShape(
        [page('She completed her BSc at McGill University in 1992.')],
        'year',
        [question]
      )
    ).toBe(true);
  });

  it('ignores a year that sits away from the subject, like a copyright line', () => {
    expect(
      pagesHoldAnswerShape(
        [
          page(
            'Julia Rucklidge studies nutrition and mental health. © 2024 University of Canterbury.'
          ),
        ],
        'year',
        [question]
      )
    ).toBe(false);
  });

  it('does not read a version number as a year', () => {
    expect(
      pagesHoldAnswerShape(
        [page('Julia Rucklidge McGill notes, version 1992.5 of the dataset.')],
        'year',
        [question]
      )
    ).toBe(false);
  });

  it('accepts a page in English for a question asked in another language', () => {
    expect(
      pagesHoldAnswerShape(
        [page('Doris Salcedo received the Rolf Schock Prize in 2017.')],
        'year',
        [
          'डोरिस सालसेडो को रॉल्फ़ शॉक पुरस्कार किस साल मिला?',
          'Doris Salcedo Rolf Schock Prize year',
        ]
      )
    ).toBe(true);
  });
});

describe('refinedKeywordQuery', () => {
  it('drops the question words and keeps the subject', () => {
    const refined = refinedKeywordQuery(
      'In which year did Julia Rucklidge earn a Bachelor of Science from McGill University?',
      8
    );
    expect(refined).toContain('rucklidge');
    expect(refined).toContain('mcgill');
    expect(refined).not.toMatch(/\b(which|did|from)\b/);
  });

  it('caps the number of terms', () => {
    expect(
      refinedKeywordQuery(
        'alpha bravo charlie delta echo foxtrot golf hotel india juliet',
        3
      ).split(' ')
    ).toHaveLength(3);
  });
});
