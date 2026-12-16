import { earlierFiguresNote } from '../utils/web/agent/earlierFigures';

describe('earlierFiguresNote', () => {
  it('lists the first sentence with a figure from each earlier answer', () => {
    const note = earlierFiguresNote([
      'The PlayStation 5 costs **$649.99** in the US. It launched in 2020.',
      'The next Bond film has no release date yet.',
      'It is about -6 °C in Chicago right now.',
    ]);
    expect(note).toContain('1. The PlayStation 5 costs $649.99 in the US.');
    expect(note).toContain('2. It is about -6 °C in Chicago right now.');
    expect(note).not.toContain('Bond');
  });

  it('keeps only the last three answers', () => {
    const note = earlierFiguresNote(['A 1.', 'B 2.', 'C 3.', 'D 4.']);
    expect(note).not.toContain('A 1.');
    expect(note).toContain('3. D 4.');
  });

  it('reads a sentence that ends with the Urdu full stop', () => {
    expect(
      earlierFiguresNote([
        'موٹروے M-2 کی لمبائی 375 کلومیٹر ہے۔ یہ لاہور سے شروع ہوتی ہے۔',
      ])
    ).toContain('1. موٹروے M-2 کی لمبائی 375 کلومیٹر ہے۔');
  });

  it('adds nothing when no earlier answer holds a figure', () => {
    expect(earlierFiguresNote(['Hello there.'])).toBeNull();
    expect(earlierFiguresNote([])).toBeNull();
  });
});
