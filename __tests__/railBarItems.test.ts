import {
  BAR_SIDE_NOT_YET_KNOWN,
  railBarItems,
} from '../components/chat-screen/railBarItems';

const header = (changes: Partial<Parameters<typeof railBarItems>[0]> = {}) =>
  railBarItems({
    sidebarBesideChat: false,
    barSide: 'right',
    restedSinceShown: true,
    ...changes,
  });

describe('railBarItems', () => {
  it('always shows the buttons on a phone with no rail, where they move with the bar', () => {
    expect(header({ barSide: null, restedSinceShown: false })).toEqual({
      shown: true,
      headerHeldInWindow: false,
    });
  });

  it('always shows them beside a permanent sidebar, where the chat never slides', () => {
    expect(
      header({ sidebarBesideChat: true, restedSinceShown: false })
    ).toEqual({ shown: true, headerHeldInWindow: false });
  });

  it('holds them back on a rail until the screen has come to rest once since it was shown', () => {
    expect(header({ restedSinceShown: false })).toEqual({
      shown: false,
      headerHeldInWindow: false,
    });
  });

  it('keeps them on the rail from then on by holding the header still while the screen slides', () => {
    expect(header()).toEqual({ shown: true, headerHeldInWindow: true });
  });

  it('treats a bar side it has not been told yet as a rail', () => {
    expect(
      header({ barSide: BAR_SIDE_NOT_YET_KNOWN, restedSinceShown: false }).shown
    ).toBe(false);
  });
});
