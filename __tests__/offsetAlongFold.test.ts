import { offsetAlongFold } from '../hooks/useOffsetAlongFold';

const UNFOLDING = { fromOffset: 0, fromInset: 20, toOffset: 10, toInset: 0 };

describe('offsetAlongFold', () => {
  it('holds the old offset until the fold inset starts to move', () => {
    expect(offsetAlongFold(UNFOLDING, 20)).toBe(0);
  });

  it('is part of the way when the fold inset is part of the way', () => {
    expect(offsetAlongFold(UNFOLDING, 15)).toBe(2.5);
  });

  it('reaches the new offset when the fold inset settles and never passes it', () => {
    expect(offsetAlongFold(UNFOLDING, 0)).toBe(10);
    expect(offsetAlongFold(UNFOLDING, -3)).toBe(10);
  });

  it('takes a new offset at once when the fold inset does not change', () => {
    const remeasured = {
      fromOffset: 9,
      fromInset: 0,
      toOffset: 10,
      toInset: 0,
    };
    expect(offsetAlongFold(remeasured, 0)).toBe(10);
  });
});
