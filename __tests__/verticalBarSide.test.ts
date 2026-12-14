import { verticalBarSide } from '../hooks/useVerticalBarSide';

describe('verticalBarSide', () => {
  it('finds the rail on the right of the folded iPhone Duo', () => {
    expect(verticalBarSide('trailing', { left: 0, right: 84 })).toBe('right');
  });

  it('finds it on the left, as in the left Split View window', () => {
    expect(verticalBarSide('leading', { left: 84, right: 0 })).toBe('left');
  });

  it('reports no rail in open portrait, where iOS keeps the bars horizontal', () => {
    expect(verticalBarSide(null, { left: 0, right: 0 })).toBeNull();
  });

  it('reports no rail when the system names an edge but gives it no inset', () => {
    expect(verticalBarSide('trailing', { left: 0, right: 0 })).toBeNull();
  });
});
