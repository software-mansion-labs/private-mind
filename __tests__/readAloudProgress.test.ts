import {
  elapsedSecondsOf,
  formatPlaybackClock,
  playbackFractionOf,
} from '../utils/read-aloud/readAloudProgress';

const base = {
  estimatedSeconds: 10,
  producedSeconds: 4,
  complete: false,
  previous: 0,
};

describe('playbackFractionOf', () => {
  it('follows the fixed estimate while chunks are still arriving', () => {
    expect(playbackFractionOf({ ...base, elapsed: 2.5 })).toBeCloseTo(0.25);
    expect(
      playbackFractionOf({ ...base, producedSeconds: 8, elapsed: 2.5 })
    ).toBeCloseTo(0.25);
  });

  it('stays just short of the end until the audio is complete', () => {
    expect(playbackFractionOf({ ...base, elapsed: 15 })).toBeLessThan(1);
  });

  it('uses the real total once complete and reaches the end with it', () => {
    expect(
      playbackFractionOf({
        ...base,
        complete: true,
        producedSeconds: 8,
        elapsed: 8,
      })
    ).toBe(1);
  });

  it('never moves back when the real total is longer than the estimate', () => {
    const before = playbackFractionOf({ ...base, elapsed: 8 });
    const after = playbackFractionOf({
      ...base,
      complete: true,
      producedSeconds: 16,
      elapsed: 8,
      previous: before,
    });
    expect(after).toBe(before);
  });

  it('never moves back without an estimate either', () => {
    const first = playbackFractionOf({
      ...base,
      estimatedSeconds: null,
      producedSeconds: 2,
      elapsed: 1,
    });
    const second = playbackFractionOf({
      ...base,
      estimatedSeconds: null,
      producedSeconds: 6,
      elapsed: 1.2,
      previous: first,
    });
    expect(second).toBeGreaterThanOrEqual(first);
  });

  it('shows nothing before any audio exists', () => {
    expect(
      playbackFractionOf({
        ...base,
        estimatedSeconds: null,
        producedSeconds: 0,
        elapsed: 0,
      })
    ).toBe(0);
  });
});

describe('elapsedSecondsOf', () => {
  it('scales the playback fraction by the total length', () => {
    expect(elapsedSecondsOf(0.25, 48)).toBe(12);
  });

  it('stays within zero and the total length', () => {
    expect(elapsedSecondsOf(-0.2, 48)).toBe(0);
    expect(elapsedSecondsOf(1.4, 48)).toBe(48);
  });

  it('is zero while the total length is unknown', () => {
    expect(elapsedSecondsOf(0.5, null)).toBe(0);
    expect(elapsedSecondsOf(0.5, 0)).toBe(0);
  });
});

describe('formatPlaybackClock', () => {
  it.each([
    [0, '0:00'],
    [12.9, '0:12'],
    [65, '1:05'],
    [600, '10:00'],
    [-3, '0:00'],
  ])('shows %s seconds as %s', (seconds, text) => {
    expect(formatPlaybackClock(seconds)).toBe(text);
  });
});
