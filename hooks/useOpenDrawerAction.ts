import { useCallback } from 'react';
import { Keyboard } from 'react-native';
import { useNavigation } from 'expo-router';
import type { DrawerContentComponentProps } from 'expo-router/drawer';
import { useTurnInFlight } from './useTurnInFlight';
import { showTurnInFlightNotice } from '../utils/turnInFlightNotice';
import { useSidebar } from '../components/drawer/SidebarContext';

export function useOpenDrawerAction() {
  const navigation: DrawerContentComponentProps['navigation'] = useNavigation();
  const turnInFlight = useTurnInFlight();
  const sidebar = useSidebar();
  return useCallback(() => {
    if (sidebar.available) {
      sidebar.toggle();
      return;
    }
    if (turnInFlight) {
      showTurnInFlightNotice();
      return;
    }
    Keyboard.dismiss();
    navigation.openDrawer();
  }, [navigation, sidebar, turnInFlight]);
}
