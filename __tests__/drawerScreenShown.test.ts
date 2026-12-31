import { drawerShowsAnotherScreen } from '../utils/drawerScreenShown';

const drawerOn = (index: number) => ({
  index,
  routes: [{ name: 'index' }, { name: 'chat/[id]' }],
});

describe('drawerShowsAnotherScreen', () => {
  it('is true once the drawer has moved on to a chat', () => {
    expect(drawerShowsAnotherScreen('index', drawerOn(1))).toBe(true);
  });

  it('is false while a screen opened over the drawer leaves the same route in front', () => {
    expect(drawerShowsAnotherScreen('index', drawerOn(0))).toBe(false);
  });

  it('is false when the drawer state cannot be read', () => {
    expect(drawerShowsAnotherScreen('index', undefined)).toBe(false);
  });
});
