interface DrawerState {
  index: number;
  routes: readonly { name: string }[];
}

export const drawerShowsAnotherScreen = (
  ownRoute: string,
  drawer?: DrawerState
) => !!drawer && drawer.routes[drawer.index]?.name !== ownRoute;
