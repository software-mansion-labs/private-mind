import { useMemo } from 'react';
import { usesNativeHeader } from '../constants/native-header';
import { useTheme } from '../context/ThemeContext';

const NO_SYSTEM_SCROLL_EDGES = {
  top: 'hidden',
  bottom: 'hidden',
  left: 'hidden',
  right: 'hidden',
} as const;

export const useNativeModalHeaderOptions = () => {
  const { theme } = useTheme();
  return useMemo(
    () => ({
      headerShown: usesNativeHeader(),
      headerTransparent: true,
      headerShadowVisible: false,
      headerTintColor: theme.text.primary,
      scrollEdgeEffects: NO_SYSTEM_SCROLL_EDGES,
    }),
    [theme.text.primary]
  );
};
