import {
  liveQualityFor,
  nextLiveSegment,
  openerForSpeed,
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
