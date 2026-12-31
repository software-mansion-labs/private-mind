import {
  BAR_SIDE_NOT_YET_KNOWN,
  railBarItems,
} from '../components/chat-screen/railBarItems';

const header = (changes: Partial<Parameters<typeof railBarItems>[0]> = {}) =>
  railBarItems({
    sidebarBesideChat: false,
    barSide: 'right',
    restedSinceShown: true,
    drawerAtRest: true,
    ...changes,
  });

describe('railBarItems', () => {
  it('always shows the buttons on a phone with no rail, where they move with the bar', () => {
    expect(header({ barSide: null, restedSinceShown: false })).toEqual({
      shown: true,
      headerHeldInWindow: false,
      railInsetHeld: false,
    });
  });

  it('always shows them beside a permanent sidebar, where the chat never slides', () => {
    expect(
      header({ sidebarBesideChat: true, restedSinceShown: false })
    ).toEqual({ shown: true, headerHeldInWindow: false, railInsetHeld: false });
  });

  it('holds them back on a rail until the screen has come to rest once since it was shown', () => {
    expect(header({ restedSinceShown: false })).toEqual({
      shown: false,
      headerHeldInWindow: false,
      railInsetHeld: false,
    });
  });

  it('keeps them on the rail from then on by holding the header still while the screen slides', () => {
    expect(header()).toEqual({
      shown: true,
      headerHeldInWindow: true,
      railInsetHeld: false,
    });
  });

  it('keeps holding them on a right rail while the drawer slides the chat aside', () => {
    expect(header({ drawerAtRest: false })).toEqual({
      shown: true,
      headerHeldInWindow: true,
      railInsetHeld: false,
    });
  });

  it('takes them off a left rail while the drawer covers it, without holding the header', () => {
    expect(header({ barSide: 'left', drawerAtRest: false })).toEqual({
      shown: false,
      headerHeldInWindow: false,
      railInsetHeld: true,
    });
  });

  it('puts them back on a left rail once the drawer is at rest', () => {
    expect(header({ barSide: 'left' })).toEqual({
      shown: true,
      headerHeldInWindow: false,
      railInsetHeld: false,
    });
  });

  it('treats a bar side it has not been told yet as a rail', () => {
    expect(
      header({ barSide: BAR_SIDE_NOT_YET_KNOWN, restedSinceShown: false }).shown
    ).toBe(false);
  });
});
