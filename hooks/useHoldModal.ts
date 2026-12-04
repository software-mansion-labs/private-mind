import { type ContextType, use, useEffect } from 'react';
import { NavigationContext } from 'expo-router/react-navigation';
import { isModalRoute } from '../constants/modal-routes';

type Navigation = NonNullable<ContextType<typeof NavigationContext>>;

const holdCounts = new WeakMap<Navigation, number>();

const focusesModal = (navigation: Navigation) => {
  const { routes, index } = navigation.getState();
  const name = routes[index]?.name;
  return name !== undefined && isModalRoute(name);
};

const enclosingModal = (navigation: Navigation) => {
  let current: Navigation | undefined = navigation;
  while (current && !focusesModal(current)) {
    current = current.getParent<Navigation>();
  }
  return current;
};

const setHoldCount = (modal: Navigation, count: number) => {
  holdCounts.set(modal, count);
  modal.setOptions({ gestureEnabled: count === 0 });
};

export const useHoldModal = (held: boolean) => {
  const navigation = use(NavigationContext);

  useEffect(() => {
    if (!held || !navigation) return;
    const modal = enclosingModal(navigation);
    if (!modal) return;
    setHoldCount(modal, (holdCounts.get(modal) ?? 0) + 1);
    return () => setHoldCount(modal, (holdCounts.get(modal) ?? 1) - 1);
  }, [held, navigation]);
};
