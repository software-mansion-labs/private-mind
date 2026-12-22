export type BarSide = 'left' | 'right' | null;

export const BAR_SIDE_NOT_YET_KNOWN = 'unknown';

const DRAWER_SIDE: BarSide = 'left';

interface HeaderState {
  sidebarBesideChat: boolean;
  barSide: BarSide | typeof BAR_SIDE_NOT_YET_KNOWN;
  restedSinceShown: boolean;
  drawerAtRest: boolean;
}

export const railBarItems = ({
  sidebarBesideChat,
  barSide,
  restedSinceShown,
  drawerAtRest,
}: HeaderState) => {
  const railMayHoldItems = !sidebarBesideChat && barSide !== null;
  if (railMayHoldItems && barSide === DRAWER_SIDE) {
    return {
      shown: restedSinceShown && drawerAtRest,
      headerHeldInWindow: false,
      railInsetHeld: !drawerAtRest,
    };
  }
  return {
    shown: !railMayHoldItems || restedSinceShown,
    headerHeldInWindow: railMayHoldItems && restedSinceShown,
    railInsetHeld: false,
  };
};
