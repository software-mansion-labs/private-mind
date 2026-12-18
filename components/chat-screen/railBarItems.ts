export type BarSide = 'left' | 'right' | null;

export const BAR_SIDE_NOT_YET_KNOWN = 'unknown';

interface HeaderState {
  sidebarBesideChat: boolean;
  barSide: BarSide | typeof BAR_SIDE_NOT_YET_KNOWN;
  restedSinceShown: boolean;
}

export const railBarItems = ({
  sidebarBesideChat,
  barSide,
  restedSinceShown,
}: HeaderState) => {
  const railMayHoldItems = !sidebarBesideChat && barSide !== null;
  return {
    shown: !railMayHoldItems || restedSinceShown,
    headerHeldInWindow: railMayHoldItems && restedSinceShown,
  };
};
