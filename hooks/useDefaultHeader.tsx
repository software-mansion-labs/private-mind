import React, { useLayoutEffect } from 'react';
import { useNavigation } from 'expo-router';
import DrawerToggleButton from '../components/drawer/DrawerToggleButton';
import { usesNativeChatHeader } from '../constants/native-header';

interface Options {
  glass?: boolean;
}

export default function useDefaultHeader({ glass = false }: Options = {}) {
  const navigation = useNavigation();

  useLayoutEffect(() => {
    if (usesNativeChatHeader()) return;
    navigation.setOptions({
      headerShadowVisible: false,
      headerLeft: () => <DrawerToggleButton glass={glass} />,
    });
  }, [navigation, glass]);
}
