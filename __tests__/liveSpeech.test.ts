import {
  liveQualityFor,
  nextLiveSegment,
  openerForSpeed,
  resumePointIn,
} from '../utils/read-aloud/liveSpeech';

describe('live speech opener', () => {
  it('waits for the first sentence by default', () => {
    expect(
      nextLiveSegment(
        'Black holes are regions of space, where gravity',
        0,
        false
      )
    ).toBeNull();
  });

  it('opens on a clause break that comes before the fifth word', () => {
    expect(
      nextLiveSegment(
        'In astrophysical terms, black holes are regions',
        0,
        false,
        'words'
      )?.text
    ).toBe('In astrophysical terms,');
  });

  it('opens after five words when no break has arrived yet', () => {
    expect(
      nextLiveSegment(
        'Black holes are regions of space where',
        0,
        false,
        'words'
      )?.text
    ).toBe('Black holes are regions of');
  });

  it('prefers a sentence end that comes before the fifth word', () => {
    expect(
      nextLiveSegment('Hi there. Black holes are regions of', 0, false, 'words')
        ?.text
    ).toBe('Hi there.');
  });

  it('keeps whole sentences after the opener', () => {
    const text =
      'Black holes are regions of space where gravity is strong. More text';
    expect(nextLiveSegment(text, 27, false, 'words')?.text).toBe(
      'space where gravity is strong.'
    );
  });
});

describe('openerForSpeed', () => {
  it('opens with a few words only on a phone that synthesizes well ahead of playback', () => {
    expect(openerForSpeed(0.2)).toBe('words');
    expect(openerForSpeed(0.65)).toBe('sentence');
  });

  it('waits for a whole sentence before the speed is known', () => {
    expect(openerForSpeed(null)).toBe('sentence');
  });
});

describe('liveQualityFor', () => {
  it('drops to fast synthesis when the last live answer barely kept ahead of playback', () => {
    expect(liveQualityFor('auto', 'balanced', 0.65)).toBe('fast');
    expect(liveQualityFor('auto', 'balanced', 0.2)).toBe('balanced');
    expect(liveQualityFor('auto', 'balanced', null)).toBe('balanced');
  });

  it('keeps the quality the user picked by hand', () => {
    expect(liveQualityFor('best', 'best', 0.9)).toBe('best');
  });
});

describe('where a live reading resumes in the answer as it is now', () => {
  it('resumes right after what was spoken while the answer still starts with it', () => {
    expect(
      resumePointIn('One sentence. Two sentences.', 'One sentence. ')
    ).toBe(14);
  });

  it('starts at the beginning when nothing was spoken yet', () => {
    expect(resumePointIn('One sentence.', '')).toBe(0);
  });

  it('finds its place when markup around the spoken words changed', () => {
    const text = 'Please be careful here. The first part arrives now.';
    expect(text.slice(resumePointIn(text, '*Please be careful here. ')!)).toBe(
      'The first part arrives now.'
    );
  });

  it('finds its place when only the punctuation after the spoken words changed', () => {
    const text = 'Zażółć gęślą jaźń; potem dalej.';
    expect(text.slice(resumePointIn(text, 'Zażółć gęślą jaźń. ')!)).toBe(
      'potem dalej.'
    );
  });

  it('has nothing left to read when the answer was cut back to what was spoken', () => {
    const text = 'It starts here. It repeats.';
    expect(
      resumePointIn(text, 'It starts here. It repeats. It repeats. ')
    ).toBe(text.length);
  });

  it('gives up when the spoken words are no longer in the answer', () => {
    expect(
      resumePointIn('A different answer now.', 'The first answer. ')
    ).toBeNull();
  });
});
