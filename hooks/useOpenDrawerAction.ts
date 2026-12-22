import { useCallback } from 'react';
import { Keyboard } from 'react-native';
import { useNavigation } from 'expo-router';
import type { DrawerContentComponentProps } from 'expo-router/drawer';
import { useTurnInFlight } from './useTurnInFlight';
import { showTurnInFlightNotice } from '../utils/turnInFlightNotice';

export function useOpenDrawerAction() {
  const navigation: DrawerContentComponentProps['navigation'] = useNavigation();
  const turnInFlight = useTurnInFlight();
  return useCallback(() => {
    if (turnInFlight) {
      showTurnInFlightNotice();
      return;
    }
    Keyboard.dismiss();
    navigation.openDrawer();
  }, [navigation, turnInFlight]);
}
