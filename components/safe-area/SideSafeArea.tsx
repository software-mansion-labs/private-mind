import React, { createContext, useContext, useMemo } from 'react';
import { View, type ViewProps } from 'react-native';
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  addSideInsets,
  NO_SIDE_INSETS,
  withoutSideInsets,
  type SideInsets,
} from './insets';

const UsedSideInsetsContext = createContext<SideInsets>(NO_SIDE_INSETS);

export const useUsedSideInsets = () => useContext(UsedSideInsetsContext);

export const useWindowSideInsets = (): SideInsets => {
  const remaining = useSafeAreaInsets();
  const used = useUsedSideInsets();
  return useMemo(() => addSideInsets(used, remaining), [used, remaining]);
};

export const useSideInsetPadding = () => {
  const { left, right } = useSafeAreaInsets();
  return useMemo(
    () => ({ paddingLeft: left, paddingRight: right }),
    [left, right]
  );
};

export const SideInsetsUsed = ({ children }: { children: React.ReactNode }) => {
  const insets = useSafeAreaInsets();
  const used = useUsedSideInsets();
  const nextUsed = useMemo(() => addSideInsets(used, insets), [used, insets]);
  const remaining = useMemo(() => withoutSideInsets(insets), [insets]);
  return (
    <UsedSideInsetsContext.Provider value={nextUsed}>
      <SafeAreaInsetsContext.Provider value={remaining}>
        {children}
      </SafeAreaInsetsContext.Provider>
    </UsedSideInsetsContext.Provider>
  );
};

const SideSafeArea = ({ style, children, ...viewProps }: ViewProps) => {
  const padding = useSideInsetPadding();
  return (
    <View {...viewProps} style={[style, padding]}>
      <SideInsetsUsed>{children}</SideInsetsUsed>
    </View>
  );
};

export default SideSafeArea;
