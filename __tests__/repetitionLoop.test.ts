import {
  endsInRepetitionLoop,
  withoutTrailingLoop,
} from '../utils/loopDetection';

const LOOP = `Jiemie... ${'C, '.repeat(80)}`;

describe('a repetition loop at the end of a streamed answer', () => {
  it('is caught for a short unit repeated many times, as in the S26 "C, C, C" case', () => {
    expect(endsInRepetitionLoop(LOOP)).toBe(true);
  });

  it('is caught for a repeated sentence', () => {
    expect(
      endsInRepetitionLoop(
        `Start. ${'I want to ask someone at home. '.repeat(8)}`
      )
    ).toBe(true);
  });

  it.each([
    'Kot, kot jest bardzo miły, kot lubi mleko, kot śpi na kanapie.',
    '1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20',
    'ha ha ha',
    '----------------------------------------------------------------------------------------------------------------------------------',
  ])('is not reported for ordinary text: %p', (text) => {
    expect(endsInRepetitionLoop(text)).toBe(false);
  });

  it('keeps one copy of the repeated unit when the answer is trimmed', () => {
    expect(withoutTrailingLoop(LOOP)).toBe('Jiemie... C,');
  });
});
